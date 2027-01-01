import { type Numeric, toBig, toSafeBig } from "@/lib/trade/numbers";

export function isAmountWithinBalance(amount: Numeric, available: Numeric): boolean {
	const amountBig = toSafeBig(amount);
	const availableBig = toSafeBig(available);
	return amountBig.gt(0) && amountBig.lte(availableBig);
}

export function exceedsBalance(amount: Numeric, available: Numeric): boolean {
	const amountBig = toSafeBig(amount);
	const availableBig = toSafeBig(available);
	return amountBig.gt(availableBig);
}

export function getPercent(part: Numeric, whole: Numeric): number {
	const partBig = toBig(part);
	const wholeBig = toBig(whole);
	if (!partBig || !wholeBig || wholeBig.eq(0)) return 0;
	return partBig.div(wholeBig).times(100).toNumber();
}

export function getAvgPrice(notional: Numeric, size: Numeric): number | null {
	const ntl = toBig(notional);
	const sz = toBig(size);
	if (!ntl || !sz || sz.eq(0)) return null;
	return ntl.div(sz).toNumber();
}

export function getRiskRewardRatio(tpPnl: number | null, slPnl: number | null): number | null {
	if (tpPnl === null || slPnl === null || slPnl >= 0) return null;
	const reward = toBig(Math.abs(tpPnl));
	const risk = toBig(Math.abs(slPnl));
	if (!reward || !risk || risk.eq(0)) return null;
	return reward.div(risk).toNumber();
}

export function get24hChange(prevDayPx: Numeric, markPx: Numeric): number | null {
	const prev = toBig(prevDayPx);
	const mark = toBig(markPx);
	if (!prev || prev.eq(0) || !mark) return null;
	// Returns percentage points (e.g. 10 => +10%), not a decimal ratio.
	// Divide by 100 before passing to `formatPercent`.
	return mark.minus(prev).div(prev).times(100).toNumber();
}

export function getOiUsd(openInterest: Numeric, markPx: Numeric): number | null {
	const oi = toBig(openInterest);
	const px = toBig(markPx);
	if (!oi || !px) return null;
	return oi.times(px).toNumber();
}

export function getPriceChange(prevDayPx: Numeric, markPx: Numeric): string | null {
	const prev = toBig(prevDayPx);
	const mark = toBig(markPx);
	if (!prev || !mark) return null;
	return mark.minus(prev).toString();
}

export interface DayRange {
	high: string;
	low: string;
}

export function getDayRange(candles: readonly { h: string; l: string }[]): DayRange | null {
	const [first, ...rest] = candles;
	if (!first) return null;
	return rest.reduce<DayRange>(
		(range, candle) => ({
			high: toSafeBig(candle.h).gt(range.high) ? candle.h : range.high,
			low: toSafeBig(candle.l).lt(range.low) ? candle.l : range.low,
		}),
		{ high: first.h, low: first.l },
	);
}

export function widenDayRange(range: DayRange | null | undefined, price: Numeric): DayRange | null {
	if (!range) return null;
	const current = toBig(price);
	if (!current) return range;
	return {
		high: current.gt(range.high) ? current.toString() : range.high,
		low: current.lt(range.low) ? current.toString() : range.low,
	};
}
