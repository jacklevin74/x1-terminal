import type { AutoTraderSettings } from "./types";
// Executor signal.js universe, including XRP (hl-ws PR #2, 2026-11-05).
// Advisory only: selection is not limited by this snapshot of executor support.
export const EXECUTOR_MARKETS = [
	"BTC",
	"ETH",
	"SOL",
	"HYPE",
	"ZEC",
	"NEAR",
	"XRP",
	"xyz:GOOGL",
	"xyz:NVDA",
	"xyz:BRENTOIL",
	"xyz:GOLD",
	"xyz:MU",
	"xyz:INTC",
] as const;
export function validateSettings(settings: AutoTraderSettings, markets: readonly string[]) {
	if (
		settings.flowPct !== undefined &&
		(!Number.isInteger(settings.flowPct) || settings.flowPct < 0 || settings.flowPct > 40)
	)
		throw new Error("Flow weight must be a whole number from 0 to 40%.");
	if (settings.closeRemovedPositions !== undefined && typeof settings.closeRemovedPositions !== "boolean")
		throw new Error("Close removed positions must be on or off.");
	if (
		settings.closeMarkets !== undefined &&
		(!Array.isArray(settings.closeMarkets) ||
			settings.closeMarkets.length > 50 ||
			!settings.closeMarkets.every(validMarket))
	)
		throw new Error("Invalid pending market closes.");
	if (settings.follow !== undefined && !/^0x[0-9a-fA-F]{40}$/.test(settings.follow))
		throw new Error("Choose a valid trader address.");
	if (
		settings.followLeverage !== undefined &&
		(!Number.isInteger(settings.followLeverage) || settings.followLeverage < 1 || settings.followLeverage > 40)
	)
		throw new Error("Max leverage must be an integer from 1 to 40.");
	if (
		settings.basket !== undefined &&
		(!Array.isArray(settings.basket) ||
			!settings.basket.length ||
			settings.basket.length > 200 ||
			!settings.basket.every((a) => typeof a === "string" && /^0x[0-9a-fA-F]{40}$/.test(a)))
	)
		throw new Error("The basket needs 1 to 200 valid trader addresses.");
	if (!Number.isInteger(settings.leverage) || settings.leverage < 1 || settings.leverage > 5)
		throw new Error("Leverage must be an integer from 1 to 5.");
	if (!Number.isFinite(settings.killPct) || settings.killPct <= 0 || settings.killPct > 0.5)
		throw new Error("Daily loss stop must be above 0% and at most 50%.");
	if (!Number.isFinite(settings.minOrderUsd) || settings.minOrderUsd < 10)
		throw new Error("Minimum order must be at least $10.");
	for (const list of [settings.include, settings.exclude])
		if (list !== null && (!Array.isArray(list) || list.some((m) => !validMarket(m))))
			throw new Error("Select valid Auto Trader market identifiers.");
	if (!markets.length) throw new Error("Market list unavailable. Refresh to retry.");
	if (!allowedMarkets(settings, markets).length && !(settings.closeRemovedPositions && settings.closeMarkets?.length))
		throw new Error("Select at least one market.");
	return settings;
}
const validMarket = (value: unknown): value is string =>
	typeof value === "string" && /^(?:[a-zA-Z0-9_-]+:)?[a-zA-Z0-9][a-zA-Z0-9._-]*$/.test(value);
// Keep saved choices visible through feed omissions. Backend support is advisory in this UI.
export function selectableMarkets(
	markets: readonly string[],
	settings?: Pick<AutoTraderSettings, "include" | "exclude">,
) {
	const current = [...new Set([...markets, "XRP"].filter(validMarket))];
	const saved = [
		...(Array.isArray(settings?.include) ? settings.include : []),
		...(Array.isArray(settings?.exclude) ? settings.exclude : []),
	].filter(validMarket);
	return [
		...new Set([
			...current,
			...saved.map((coin) => current.find((m) => m === coin || m.split(":").at(-1) === coin) ?? coin),
		]),
	];
}
export function allowedMarkets(settings: Pick<AutoTraderSettings, "include" | "exclude">, markets: readonly string[]) {
	return selectableMarkets(markets, settings).filter(
		(coin) =>
			(!settings.include || settings.include.includes(coin) || settings.include.includes(coin.split(":").at(-1)!)) &&
			!(settings.exclude?.includes(coin) || settings.exclude?.includes(coin.split(":").at(-1)!)),
	);
}
// Inputs are live snapshots; missing values remain unavailable, never fabricated zero.
// Unified spot USDC `total` already is the account equity: do not add unrealized PNL or
// perp account values to it (same rule as summarizeAccount in lib/positions/account-summary.ts,
// which is reconciled against a live account). Portfolio margin is deliberately unsupported.
export function accountEquity(
	mode: string | undefined,
	main:
		| { marginSummary: { accountValue: string }; assetPositions: { position: { unrealizedPnl: string } }[] }
		| undefined,
	xyz: typeof main,
	spot: { balances: { coin: string; total: string }[] } | undefined,
): number | null {
	if (!mode || !main || !xyz || !["disabled", "default", "dexAbstraction", "unifiedAccount"].includes(mode))
		return null;
	const value =
		mode === "unifiedAccount"
			? spot
				? Number(spot.balances.find((b) => b.coin === "USDC")?.total ?? "0")
				: NaN
			: Number(main.marginSummary.accountValue) + Number(xyz.marginSummary.accountValue);
	return Number.isFinite(value) ? value : null;
}
