// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { LiveOrderTicket } from "@/components/trade/tradebox/live-order-ticket";

const mock = vi.hoisted(() => ({ ask: 101, place: vi.fn(), modify: vi.fn(), orders: [] as unknown[] }));
vi.mock("@hypeterminal/hl-react", () => ({
	useOrderbookSubscription: () => ({
		data: { time: Date.now(), levels: [[{ px: "100" }], [{ px: String(mock.ask) }]] },
	}),
}));
vi.mock("@/lib/hyperliquid", () => ({
	useExchange: (key: string) => ({ mutateAsync: key === "order" ? mock.place : mock.modify }),
	useSubscription: () => ({ data: { orders: mock.orders } }),
}));
vi.mock("@lingui/react/macro", () => ({ useLingui: () => ({ t: String.raw }) }));
vi.mock("@lingui/core/macro", () => ({ t: (str: TemplateStringsArray) => str[0] }));
it.each(["chase", "trailingStop"] as const)(
	"%s amends confirmed remaining size and stops on rejection or cancellation",
	async (mode) => {
		vi.clearAllMocks();
		mock.orders = [];
		mock.ask = 101;
		const chase = mode === "chase";
		vi.useFakeTimers();
		vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
		const div = document.createElement("div");
		document.body.append(div);
		const root = createRoot(div);
		const render = (mark: number) =>
			act(() =>
				root.render(
					<LiveOrderTicket
						coin="BTC"
						asset={0}
						mode={mode}
						owner="0x123"
						mark={mark}
						size={2}
						reduceOnly
						buy={false}
						spot={false}
						szDecimals={3}
						button={{ variant: "sell", disabled: false, text: "Sell", action: vi.fn() }}
					/>,
				),
			);
		const ok = { status: "ok", response: { data: { statuses: ["waitingForTrigger"] } } };
		mock.place.mockResolvedValue(ok);
		mock.modify.mockResolvedValue(
			chase ? { status: "ok", response: { data: { statuses: [{ error: "Rejected" }] } } } : ok,
		);
		try {
			render(100);
			const input = div.querySelector("input");
			if (!input) throw Error("No order input");
			act(() => {
				Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(input, "5");
				input.dispatchEvent(new Event("input", { bubbles: true }));
			});
			await act(async () => div.querySelector("button")?.click());
			expect(mock.place).toHaveBeenCalledOnce();
			const initial = mock.place.mock.calls[0][0].orders[0];
			expect(initial.p).toBe(chase ? "100.99" : "95");
			mock.ask = 100.5;
			mock.orders = [
				{
					oid: 42,
					coin: "BTC",
					cloid: initial.c,
					side: "A",
					reduceOnly: true,
					isTrigger: !chase,
					limitPx: initial.p,
					triggerPx: "95",
					sz: "1.25",
				},
			];
			render(110);
			render(108);
			await act(async () => {
				await vi.advanceTimersByTimeAsync(1000);
			});
			expect(mock.modify).toHaveBeenCalledWith(
				expect.objectContaining({
					oid: 42,
					order: expect.objectContaining({ p: chase ? "100.49" : "105", s: "1.25", r: true }),
				}),
			);
			mock.orders = [];
			render(120);
			await act(async () => {
				await vi.advanceTimersByTimeAsync(12000);
			});
			expect(mock.modify).toHaveBeenCalledOnce();
			expect(mock.place).toHaveBeenCalledOnce();
			expect(div.textContent).toContain(chase ? "Rejected" : "Tracking ended");
		} finally {
			act(() => root.unmount());
			div.remove();
			vi.useRealTimers();
			vi.unstubAllGlobals();
		}
	},
);
