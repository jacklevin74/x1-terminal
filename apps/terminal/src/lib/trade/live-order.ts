import Big from "big.js";
import type { ExchangeOrder } from "@/config/trade";

export type TrackingMode = "chase" | "trailingStop";
export interface TrackingSettings {
	mode: TrackingMode;
	buy: boolean;
	decimals: number;
	distance: number;
	percent: boolean;
	bound: number;
}

// Prices may always be integers. Fractional prices need both five significant
// figures and the market's asset-specific decimal cap.
function places(px: number, decimals: number) {
	return Math.max(0, Math.min(decimals, 4 - Math.floor(Math.log10(px))));
}

export function chasePrice(bid: number, ask: number, settings: TrackingSettings, current?: number) {
	const { buy, bound, decimals } = settings;
	if (!(bid > 0 && ask > bid && Number.isFinite(ask) && Number.isFinite(bound) && bound > 0)) return null;
	const best = buy ? bid : ask;
	// Never bid against our own resting order.
	if (best === current) return best;
	const step = 10 ** -places(buy ? best : best * (1 - 1e-9), decimals);
	const inside = Number(new Big(best).plus(buy ? step : -step));
	const desired = inside > bid && inside < ask ? inside : best;
	const capped = buy ? Math.min(desired, bound) : Math.max(desired, bound);
	const px = Number(new Big(capped).toFixed(places(capped, decimals), buy ? Big.roundDown : Big.roundUp));
	return px > 0 && (buy ? px < ask : px > bid) ? px : null;
}

export function trailingPrice(mark: number, settings: TrackingSettings, current?: number) {
	const { buy, distance, percent, decimals } = settings;
	if (
		!Number.isFinite(mark) ||
		mark <= 0 ||
		!Number.isFinite(distance) ||
		distance <= 0 ||
		(percent && distance >= 100)
	)
		return null;
	const offset = percent ? new Big(mark).times(distance).div(100) : new Big(distance);
	const raw = Number(new Big(mark).plus(buy ? offset : offset.times(-1)));
	if (!Number.isFinite(raw) || raw <= 0) return null;
	const candidate = Number(new Big(raw).toFixed(places(raw, decimals), buy ? Big.roundUp : Big.roundDown));
	if (candidate <= 0) return null;
	if (current === undefined) return candidate;
	return buy ? Math.min(current, candidate) : Math.max(current, candidate);
}

export function trackingOrder(
	settings: TrackingSettings,
	asset: number,
	size: string,
	reduceOnly: boolean,
	price: number,
	cloid: `0x${string}`,
): ExchangeOrder {
	const p = new Big(price).toFixed();
	return {
		a: asset,
		b: settings.buy,
		p,
		s: size,
		r: reduceOnly,
		c: cloid,
		t:
			settings.mode === "chase" ? { limit: { tif: "Alo" } } : { trigger: { isMarket: true, triggerPx: p, tpsl: "sl" } },
	};
}
