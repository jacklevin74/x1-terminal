import type { InfoClient } from "@nktkas/hyperliquid";
import type { Address } from "viem";
import { buildOrderPlan } from "@/domain/trade/order-intent";
import type { SubmitPlanInput } from "@/hooks/trade/use-submit-plan";
import type { OrderResult } from "@/lib/trade/extract-order-status";

// Waits before each position re-read; fills can take a moment to appear in clearinghouseState.
const SETTLE_DELAYS_MS = [0, 400, 800, 1600];

// Discover every perpetual venue, including positions outside the signal list.
// Each position is closed independently: one failure never blocks the others.
export async function closeNow({
	info,
	master,
	check,
	submit,
	settleDelaysMs = SETTLE_DELAYS_MS,
}: {
	info: InfoClient;
	master: Address;
	check: () => void;
	submit: (plan: SubmitPlanInput) => Promise<OrderResult>;
	settleDelaysMs?: readonly number[];
}) {
	const dexes = await info.perpDexs();
	check();
	const venues = [
		{ dex: "", index: -1 },
		...dexes.flatMap((dex, index) => (dex?.name ? [{ dex: dex.name, index }] : [])),
	];
	const snapshot = await Promise.all(
		venues.map(async (venue) => {
			const [state, meta, mids] = await Promise.all([
				info.clearinghouseState({ user: master, dex: venue.dex }),
				info.meta({ dex: venue.dex }),
				info.allMids({ dex: venue.dex }),
			]);
			return { venue, state, meta, mids };
		}),
	);
	check();
	const failures: string[] = [];
	const plans = snapshot.flatMap(({ venue, state, meta, mids }) =>
		state.assetPositions
			.filter((p) => Number(p.position.szi) !== 0)
			.flatMap(({ position }) => {
				const index = meta.universe.findIndex((m) => m.name === position.coin),
					market = meta.universe[index];
				const size = Math.abs(Number(position.szi)),
					price = Number(mids[position.coin]);
				if (!market || !Number.isFinite(size) || size <= 0 || !Number.isFinite(price) || price <= 0) {
					failures.push(`${position.coin}: close inputs could not be verified, no order sent`);
					return [];
				}
				const plan = buildOrderPlan({
					kind: "marketClose",
					assetId: venue.index < 0 ? index : 100000 + venue.index * 10000 + index,
					size,
					szDecimals: market.szDecimals,
					isLong: Number(position.szi) > 0,
					markPx: price,
					slippageBps: 100,
				});
				if (plan.errors.length) {
					failures.push(`${position.coin}: ${plan.errors.join("; ")}`);
					return [];
				}
				plan.orders = plan.orders.map((order) => ({ ...order, t: { limit: { tif: "Ioc" as const } } }));
				return [{ coin: position.coin, plan }];
			}),
	);
	const found = plans.length + failures.length;
	let accepted = 0;
	for (const { coin, plan } of plans) {
		check();
		let result: OrderResult;
		try {
			result = await submit(plan);
		} catch (error) {
			result = { ok: false, error: error instanceof Error ? error.message : "Order failed" };
		}
		check();
		if (result.ok) accepted++;
		else failures.push(`${coin}: ${result.error.replace(/[.\s]+$/, "")}`);
	}
	let open: string[] = [];
	for (const delay of accepted ? settleDelaysMs : [0]) {
		if (delay > 0) await new Promise((resolve) => setTimeout(resolve, delay));
		check();
		const remaining = await Promise.all(venues.map((v) => info.clearinghouseState({ user: master, dex: v.dex })));
		check();
		open = remaining.flatMap((s) =>
			s.assetPositions.filter((p) => Number(p.position.szi) !== 0).map((p) => p.position.coin),
		);
		if (!open.length) return found;
	}
	throw new Error(
		failures.length
			? `Close failed for ${failures.join("; ")}. Still open: ${open.join(", ")}. Auto Trader remains paused. Check positions before retrying.`
			: `Close orders submitted, but positions remain open or fills are not yet reflected (${open.join(", ")}). Auto Trader is paused. Refresh positions before retrying.`,
	);
}
