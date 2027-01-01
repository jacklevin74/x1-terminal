import { type Big, isPositive, type Numeric, toBig, toSafeBig } from "./numbers";
import type { Side } from "./types";

function toPositivePriceString(price: Big, decimals: number): string | null {
	const rounded = price.round(decimals);
	return rounded.gt(0) ? rounded.toFixed(decimals) : null;
}

export function calculateTpPrice(
	referencePrice: Numeric,
	side: Side,
	tpPercent: Numeric,
	decimals: number,
): string | null {
	const ref = toSafeBig(referencePrice);
	const pct = toSafeBig(tpPercent);
	if (ref.lte(0) || pct.lte(0)) return null;

	const percentValue = ref.times(pct).div(100);
	const price = side === "buy" ? ref.plus(percentValue) : ref.minus(percentValue);
	return toPositivePriceString(price, decimals);
}

export function calculateSlPrice(
	referencePrice: Numeric,
	side: Side,
	slPercent: Numeric,
	decimals: number,
): string | null {
	const ref = toSafeBig(referencePrice);
	const pct = toSafeBig(slPercent);
	if (ref.lte(0) || pct.lte(0)) return null;

	const percentValue = ref.times(pct).div(100);
	const price = side === "buy" ? ref.minus(percentValue) : ref.plus(percentValue);
	return toPositivePriceString(price, decimals);
}

export function calculatePercentFromPrice(
	referencePrice: Numeric,
	targetPrice: Numeric,
	side: Side,
	type: "tp" | "sl",
): number | null {
	const ref = toSafeBig(referencePrice);
	const target = toSafeBig(targetPrice);
	if (ref.lte(0) || target.lte(0)) return null;

	const percent = target.minus(ref).div(ref).times(100).toNumber();
	return type === "tp" ? (side === "buy" ? percent : -percent) : side === "buy" ? -percent : percent;
}

interface TpSlCalcParams {
	referencePrice: Numeric;
	side: Side;
	size: Numeric;
}

export function calculateEstimatedPnl(params: TpSlCalcParams, targetPrice: Numeric): number | null {
	const ref = toSafeBig(params.referencePrice);
	const target = toSafeBig(targetPrice);
	const sz = toSafeBig(params.size);
	if (ref.lte(0) || target.lte(0) || sz.lte(0)) return null;

	const pnl = target.minus(ref).times(sz).toNumber();
	return params.side === "buy" ? pnl : -pnl;
}

export function validateTpPrice(referencePrice: Numeric, tpPrice: Numeric, side: Side): boolean {
	const ref = toSafeBig(referencePrice);
	const tp = toSafeBig(tpPrice);
	if (ref.lte(0) || tp.lte(0)) return false;
	return side === "buy" ? tp.gt(ref) : tp.lt(ref);
}

export function validateSlPrice(referencePrice: Numeric, slPrice: Numeric, side: Side): boolean {
	const ref = toSafeBig(referencePrice);
	const sl = toSafeBig(slPrice);
	if (ref.lte(0) || sl.lte(0)) return false;
	return side === "buy" ? sl.lt(ref) : sl.gt(ref);
}

export function isInvalidLegEntry(price: string, invalidAmount: string | null): boolean {
	return invalidAmount !== null || (price.trim() !== "" && !isPositive(price));
}

export function getTpSlValidationError(
	referencePrice: Numeric,
	tpPrice: Numeric,
	slPrice: Numeric,
	side: Side,
): string | null {
	if (toSafeBig(tpPrice).gt(0) && !validateTpPrice(referencePrice, tpPrice, side)) {
		return side === "buy" ? "TP must be above entry price" : "TP must be below entry price";
	}
	if (toSafeBig(slPrice).gt(0) && !validateSlPrice(referencePrice, slPrice, side)) {
		return side === "buy" ? "SL must be below entry price" : "SL must be above entry price";
	}
	return null;
}

export interface RiskRewardDisplay {
	risk: number;
	reward: number;
	label: string;
	isFavorable: boolean;
}

export function formatRiskRewardRatio(ratio: Numeric): RiskRewardDisplay | null {
	const ratioBig = toBig(ratio);
	if (!ratioBig || ratioBig.lte(0)) return null;

	const ratioNum = ratioBig.toNumber();
	const isFavorable = ratioNum >= 1;

	if (ratioNum >= 1) {
		const rounded = ratioBig.round(1).toNumber();
		const isWhole = rounded === Math.round(rounded);
		return {
			risk: 1,
			reward: rounded,
			label: `1:${isWhole ? Math.round(rounded) : rounded.toFixed(1)}`,
			isFavorable,
		};
	}

	const inverted = toSafeBig(1).div(ratioBig);
	const rounded = inverted.round(1).toNumber();
	const isWhole = rounded === Math.round(rounded);
	return {
		risk: rounded,
		reward: 1,
		label: `${isWhole ? Math.round(rounded) : rounded.toFixed(1)}:1`,
		isFavorable,
	};
}

export function getSignedDistance(price: number | null, referencePrice: number, pnl: number | null): number | null {
	if (!isPositive(price) || !isPositive(referencePrice) || pnl === null) return null;
	return (Math.abs(price - referencePrice) / referencePrice) * Math.sign(pnl);
}

export type TargetUnit = "percent" | "usd";

interface TargetPriceInput extends TpSlCalcParams {
	type: "tp" | "sl";
	unit: TargetUnit;
	amount: string;
	decimals: number;
}

export function getTargetPrice(input: TargetPriceInput): string | null {
	const ref = toSafeBig(input.referencePrice);
	const size = toSafeBig(input.size);
	if (ref.lte(0) || (input.unit === "usd" && size.lte(0))) return null;
	const percent = input.unit === "usd" ? toSafeBig(input.amount).div(ref.times(size)).times(100) : input.amount;
	const calculate = input.type === "tp" ? calculateTpPrice : calculateSlPrice;
	const price = calculate(ref.toString(), input.side, percent.toString(), input.decimals);
	return price && toSafeBig(price).gt(0) ? price : null;
}

export function getTargetAmount(
	params: TpSlCalcParams & { type: "tp" | "sl"; unit: TargetUnit },
	targetPrice: Numeric,
): string {
	if (params.unit === "percent") {
		const percent = calculatePercentFromPrice(params.referencePrice, targetPrice, params.side, params.type);
		return percent === null ? "" : toSafeBig(percent).round(2).toString();
	}
	const pnl = calculateEstimatedPnl(params, targetPrice);
	if (pnl === null) return "";
	return toSafeBig(params.type === "tp" ? pnl : -pnl)
		.round(2)
		.toString();
}
