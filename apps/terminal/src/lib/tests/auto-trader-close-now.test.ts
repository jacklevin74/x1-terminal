import type { InfoClient } from "@nktkas/hyperliquid";
import { expect, it, vi } from "vitest";
import { closeNow } from "@/lib/auto-trader/close-now";

const master = `0x${"ab".repeat(20)}` as const;
function fixture() {
	let reads = 0;
	const info = {
		perpDexs: async () => [null, { name: "xyz" }],
		meta: async ({ dex }: { dex: string }) => ({ universe: [{ name: dex ? "xyz:MU" : "BTC", szDecimals: 3 }] }),
		allMids: async () => ({ BTC: "100", "xyz:MU": "100" }),
		clearinghouseState: vi.fn(async ({ dex }: { dex: string }) => ({
			assetPositions: reads++ < 2 ? [{ position: { coin: dex ? "xyz:MU" : "BTC", szi: dex ? "-1" : "1" } }] : [],
		})),
	};
	const submit = vi.fn().mockResolvedValue({ ok: true, outcome: "filled" });
	return { info: info as unknown as InfoClient, submit };
}
it("closes both native and builder venues immediately with reduce-only orders and verifies positions", async () => {
	const { info, submit } = fixture();
	expect(await closeNow({ info, master, check: () => {}, submit })).toBe(2);
	const orders = submit.mock.calls.flatMap(([plan]) => plan.orders);
	expect(orders.map((o) => o.a)).toEqual([0, 110000]);
	expect(orders.every((o) => o.r && o.t.limit.tif === "Ioc")).toBe(true);
	expect(orders.map((o) => o.b)).toEqual([false, true]);
});
it("keeps closing the other positions after one exchange rejection and reports the failed one", async () => {
	const { info, submit } = fixture();
	let reads = 0;
	vi.mocked(info.clearinghouseState).mockImplementation(
		async ({ dex }) =>
			({
				assetPositions:
					dex && reads++ < 2
						? [{ position: { coin: "xyz:MU", szi: "-1" } }]
						: dex
							? []
							: [{ position: { coin: "BTC", szi: "1" } }],
			}) as never,
	);
	submit
		.mockResolvedValueOnce({ ok: false, error: "rejected." })
		.mockResolvedValueOnce({ ok: true, outcome: "filled" });
	const error = await closeNow({ info, master, check: () => {}, submit, settleDelaysMs: [0, 0] }).catch(
		(e: Error) => e,
	);
	expect(submit).toHaveBeenCalledTimes(2);
	expect((error as Error).message).toBe(
		"Close failed for BTC: rejected. Still open: BTC. Auto Trader remains paused. Check positions before retrying.",
	);
});
it("does not wait for fills when no close order was accepted", async () => {
	const { info, submit } = fixture();
	vi.mocked(info.clearinghouseState).mockImplementation(
		async ({ dex }) => ({ assetPositions: [{ position: { coin: dex ? "xyz:MU" : "BTC", szi: "1" } }] }) as never,
	);
	submit.mockRejectedValueOnce(new Error("network down")).mockResolvedValue({ ok: false, error: "rejected" });
	await expect(closeNow({ info, master, check: () => {}, submit })).rejects.toThrow(
		"Close failed for BTC: network down; xyz:MU: rejected. Still open: BTC, xyz:MU.",
	);
	expect(submit).toHaveBeenCalledTimes(2);
	expect(info.clearinghouseState).toHaveBeenCalledTimes(4);
});
it("still closes the other positions when one market has no mid price", async () => {
	const { info, submit } = fixture();
	(info as unknown as { allMids: unknown }).allMids = async ({ dex }: { dex: string }) =>
		dex ? { "xyz:MU": "100" } : {};
	let reads = 0;
	vi.mocked(info.clearinghouseState).mockImplementation(
		async ({ dex }) =>
			({
				assetPositions:
					dex && reads++ < 1
						? [{ position: { coin: "xyz:MU", szi: "-1" } }]
						: dex
							? []
							: [{ position: { coin: "BTC", szi: "1" } }],
			}) as never,
	);
	await expect(closeNow({ info, master, check: () => {}, submit, settleDelaysMs: [0] })).rejects.toThrow(
		"Close failed for BTC: close inputs could not be verified, no order sent. Still open: BTC.",
	);
	expect(submit.mock.calls.flatMap(([plan]) => plan.orders).map((o) => o.a)).toEqual([110000]);
});
it("re-reads positions a bounded number of times before reporting fills as missing", async () => {
	const { info, submit } = fixture();
	let reads = 0;
	vi.mocked(info.clearinghouseState).mockImplementation(
		async ({ dex }) =>
			({ assetPositions: reads++ < 6 ? [{ position: { coin: dex ? "xyz:MU" : "BTC", szi: "1" } }] : [] }) as never,
	);
	expect(await closeNow({ info, master, check: () => {}, submit, settleDelaysMs: [0, 1, 1] })).toBe(2);
	expect(info.clearinghouseState).toHaveBeenCalledTimes(8);
});
it("sends no orders after an account change", async () => {
	const { info, submit } = fixture();
	await expect(
		closeNow({
			info,
			master,
			check: () => {
				throw Error("Wallet changed");
			},
			submit,
		}),
	).rejects.toThrow("Wallet changed");
	expect(submit).not.toHaveBeenCalled();
});
it("does not claim completion when residual positions remain", async () => {
	const { info, submit } = fixture();
	vi.mocked(info.clearinghouseState).mockImplementation(
		async ({ dex }) => ({ assetPositions: [{ position: { coin: dex ? "xyz:MU" : "BTC", szi: "1" } }] }) as never,
	);
	await expect(closeNow({ info, master, check: () => {}, submit, settleDelaysMs: [0, 1] })).rejects.toThrow(
		"positions remain open or fills are not yet reflected (BTC, xyz:MU)",
	);
	expect(info.clearinghouseState).toHaveBeenCalledTimes(6);
});
