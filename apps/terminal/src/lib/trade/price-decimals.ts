import { type Numeric, toNumber } from "@/lib/trade/numbers";

const MAX_SIG_FIGS = 5;
const MAX_PERP_DECIMALS = 6;
const MAX_SPOT_DECIMALS = 8;

export function getMarketPriceDecimals(price: Numeric, szDecimals = 0, isSpot = false): number {
	const maxDecimals = Math.max(0, (isSpot ? MAX_SPOT_DECIMALS : MAX_PERP_DECIMALS) - szDecimals);
	const value = Math.abs(toNumber(price) ?? 0);
	if (!value) return Math.min(2, maxDecimals);
	const integerDigits = Math.floor(Math.log10(value)) + 1;
	return Math.min(maxDecimals, Math.max(0, MAX_SIG_FIGS - integerDigits));
}
