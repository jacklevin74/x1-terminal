import { useLingui } from "@lingui/react/macro";
import { ArrowSquareOutIcon } from "@phosphor-icons/react";
import { get24hChange, getOiUsd, getPriceChange, widenDayRange } from "@/domain/market";
import { useDayRange } from "@/hooks/trade/use-day-range";
import { useTickFlash } from "@/hooks/ui/use-tick-flash";
import { formatNumber, formatPercent, formatUSD, shortenAddress } from "@/lib/format";
import {
	getExplorerTokenUrl,
	type SpotMarketInfo,
	type UnifiedMarketInfo,
	useSelectedMarketInfo,
	useSubscription,
} from "@/lib/hyperliquid";
import { toBig } from "@/lib/trade/numbers";
import { getMarketPriceDecimals } from "@/lib/trade/price-decimals";
import { getValueColorClass } from "@/lib/ui/value-color";
import { FundingCountdown } from "./chart/funding-countdown";
import { FundingOutlook } from "./chart/funding-outlook";
import { StatBlock } from "./chart/stat-block";
import { MoodSlot } from "./mood/mood-slot";

function getSpotTokenAddress(market: UnifiedMarketInfo | undefined): string | null {
	if (market?.kind !== "spot") return null;
	const baseToken = market.tokensInfo[0];
	if (!baseToken) return null;
	const tokenId = (baseToken as { tokenId?: string }).tokenId;
	if (!tokenId || !tokenId.startsWith("0x")) return null;
	return tokenId;
}

function getSpotSubscriptionCoin(market: UnifiedMarketInfo | undefined): string {
	if (market?.kind !== "spot") return "";
	return `@${(market as SpotMarketInfo).index}`;
}

export function MarketOverview() {
	const { t } = useLingui();
	const { data: selectedMarketInfo } = useSelectedMarketInfo();

	const isSpot = selectedMarketInfo?.kind === "spot";
	const perpCoin = selectedMarketInfo?.name ?? "";
	const spotCoin = getSpotSubscriptionCoin(selectedMarketInfo);

	const { data: perpCtxEvent } = useSubscription(
		"activeAssetCtx",
		{ coin: perpCoin },
		{ enabled: !!perpCoin && !isSpot },
	);
	const { data: spotCtxEvent } = useSubscription(
		"activeSpotAssetCtx",
		{ coin: spotCoin },
		{ enabled: !!spotCoin && isSpot },
	);

	const liveCtx = isSpot ? spotCtxEvent?.ctx : perpCtxEvent?.ctx;
	const perpCtx = perpCtxEvent?.ctx;

	const markPxLive = liveCtx?.markPx;
	const dayNtlVlm = liveCtx?.dayNtlVlm;
	const oraclePx = perpCtx?.oraclePx;
	const funding = perpCtx?.funding;

	const markPxForDisplay = markPxLive ?? selectedMarketInfo?.markPx;
	const prevDayForChange = liveCtx?.prevDayPx ?? selectedMarketInfo?.prevDayPx;
	const markForChange = markPxLive ?? selectedMarketInfo?.markPx;

	const fundingNum = toBig(funding)?.toNumber() ?? 0;
	const change24h = get24hChange(prevDayForChange, markForChange);
	const priceChange = getPriceChange(prevDayForChange, markForChange);
	const oiUsd = getOiUsd(perpCtx?.openInterest, perpCtx?.markPx);
	const { data: dayRange } = useDayRange(isSpot ? spotCoin : perpCoin);
	const range = widenDayRange(dayRange, markPxForDisplay);
	const spotTokenAddress = getSpotTokenAddress(selectedMarketInfo);

	const priceRef = useTickFlash<HTMLSpanElement>(markPxForDisplay, perpCoin);

	const priceDecimals = getMarketPriceDecimals(markPxForDisplay, selectedMarketInfo?.szDecimals, isSpot);
	const heroPrice =
		markPxForDisplay != null ? formatUSD(markPxForDisplay, { compact: false, decimals: priceDecimals }) : "—";
	const changePct = change24h !== null ? formatPercent(change24h / 100, { signDisplay: "exceptZero" }) : "—";
	const compactUsd = { notation: "compact", compactDisplay: "short" } as const;

	return (
		<div className="flex min-w-0 flex-nowrap items-center gap-4 xl:gap-6">
			<div className="flex shrink-0 flex-col gap-1">
				<span className="text-2xs text-fg-muted">{t`Mark`}</span>
				<span ref={priceRef} className="text-base/5 font-medium tabular-nums text-fg">
					{heroPrice}
				</span>
			</div>
			<StatBlock
				label={t`24h change`}
				value={
					priceChange === null
						? changePct
						: `${formatNumber(priceChange, { decimals: priceDecimals, signDisplay: "exceptZero" })} / ${changePct}`
				}
				valueClass={change24h === null ? "text-fg-muted" : getValueColorClass(change24h)}
			/>
			<StatBlock label={t`24h high`} value={formatUSD(range?.high, { compact: false, decimals: priceDecimals })} />
			<StatBlock label={t`24h low`} value={formatUSD(range?.low, { compact: false, decimals: priceDecimals })} />
			{!isSpot && (
				<>
					<StatBlock label={t`Oracle`} value={formatUSD(oraclePx, { compact: false, decimals: priceDecimals })} />
					<StatBlock label={t`24h volume`} value={formatUSD(dayNtlVlm, compactUsd)} />
					<StatBlock label={t`Open Interest`} value={formatUSD(oiUsd, compactUsd)} />
					<StatBlock
						label={t`Funding / Countdown`}
						tooltip={<FundingOutlook rate={fundingNum} />}
						value={
							<>
								<span className={getValueColorClass(fundingNum)}>
									{formatPercent(fundingNum, { minimumFractionDigits: 4, signDisplay: "exceptZero" })}
								</span>
								<FundingCountdown />
							</>
						}
					/>
				</>
			)}
			{isSpot && <StatBlock label={t`24h volume`} value={formatUSD(dayNtlVlm, compactUsd)} />}
			{spotTokenAddress && (
				<StatBlock
					label={t`Token`}
					value={
						<a
							href={getExplorerTokenUrl(spotTokenAddress)}
							target="_blank"
							rel="noopener noreferrer"
							className="inline-flex items-center gap-1 text-fg transition-colors hover:text-brand"
						>
							{shortenAddress(spotTokenAddress, 4, 4)}
							<ArrowSquareOutIcon className="size-3 shrink-0 text-fg-muted" aria-hidden="true" />
						</a>
					}
				/>
			)}
			<MoodSlot />
		</div>
	);
}
