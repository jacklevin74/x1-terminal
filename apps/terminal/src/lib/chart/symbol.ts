import { CHART_DEFAULT_PRICESCALE, CHART_QUOTE_ASSET } from "@/config/chart";
import { getMarketPriceDecimals } from "@/lib/trade/price-decimals";

export function coinFromSymbolName(symbolName: string): string {
	const trimmed = symbolName.trim();

	const colonIdx = trimmed.indexOf(":");
	if (colonIdx === -1) return trimmed;

	const beforeColon = trimmed.slice(0, colonIdx);

	const isExchangePrefix =
		beforeColon.toLowerCase() === "hyperliquid" ||
		(beforeColon === beforeColon.toUpperCase() && beforeColon.length > 4);

	if (isExchangePrefix) {
		return trimmed.slice(colonIdx + 1).trim();
	}

	return trimmed;
}

export function symbolFromCoin(coin: string): string {
	return `${coin}/${CHART_QUOTE_ASSET}`;
}

export function inferPriceScaleFromMids(
	coin: string,
	mids: Record<string, string>,
	szDecimals?: number,
	isSpot = false,
): number {
	const mid = mids[coin];
	if (typeof mid === "string" && mid.length > 0) {
		return 10 ** getMarketPriceDecimals(mid, szDecimals, isSpot);
	}
	return CHART_DEFAULT_PRICESCALE;
}
