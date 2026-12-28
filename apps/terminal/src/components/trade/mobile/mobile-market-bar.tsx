import { ButtonIcon } from "@hypeterminal/ui";
import { t } from "@lingui/core/macro";
import { CaretDownIcon, FireIcon } from "@phosphor-icons/react";
import { Skeleton } from "boneyard-js/react";
import { useState } from "react";
import { UI_TEXT } from "@/config/ui-text";
import { get24hChange, getOiUsd } from "@/domain/market";
import { useTickFlash } from "@/hooks/ui/use-tick-flash";
import { cn } from "@/lib/cn";
import { formatPercent, formatPrice, formatUSD } from "@/lib/format";
import { useSelectedMarketInfo } from "@/lib/hyperliquid";
import { toBig } from "@/lib/trade/numbers";
import { getValueColorClass } from "@/lib/ui/value-color";
import { useExchangeScope } from "@/providers/exchange-scope";
import { useMarketActions } from "@/stores/use-market-store";
import { TokenSelector } from "../chart/token-selector";

const overviewText = UI_TEXT.MARKET_OVERVIEW;

interface Props {
	className?: string;
}

export function MobileMarketBar({ className }: Props) {
	const [statsOpen, setStatsOpen] = useState(false);
	const { data: selectedMarket, isLoading } = useSelectedMarketInfo();
	const { scope } = useExchangeScope();
	const { setSelectedMarket } = useMarketActions();

	const fundingNum = toBig(selectedMarket?.funding)?.toNumber() ?? 0;
	const markPx = selectedMarket?.markPx;
	const change24h = get24hChange(selectedMarket?.prevDayPx, selectedMarket?.markPx);
	const oiUsd = getOiUsd(selectedMarket?.openInterest, selectedMarket?.markPx);
	const priceRef = useTickFlash<HTMLDivElement>(markPx, selectedMarket?.name ?? "");

	return (
		<div className={cn("shrink-0 bg-surface", className)}>
			<div className="h-12 pl-3 pr-1 flex items-center justify-between gap-2">
				<TokenSelector
					selectedMarket={selectedMarket}
					onValueChange={(marketName: string) => setSelectedMarket(scope, marketName)}
				/>
				<div className="flex shrink-0 items-center gap-1">
					<Skeleton name="market-price" loading={isLoading}>
						<div className="flex items-baseline gap-2">
							<div ref={priceRef} className="text-base font-medium tabular-nums text-fg">
								{formatPrice(markPx ?? null, { szDecimals: selectedMarket?.szDecimals })}
							</div>
							{typeof change24h === "number" && (
								<div className={cn("text-xs tabular-nums", getValueColorClass(change24h))}>
									{change24h >= 0 ? "+" : ""}
									{change24h.toFixed(2)}%
								</div>
							)}
						</div>
					</Skeleton>
					<ButtonIcon
						variant="ghost"
						intent="neutral"
						size="sm"
						aria-expanded={statsOpen}
						aria-label={statsOpen ? t`Hide market stats` : t`Show market stats`}
						onClick={() => setStatsOpen((open) => !open)}
					>
						<CaretDownIcon
							className={cn(
								"size-4 text-fg-muted transition-transform duration-150 ease-out motion-reduce:transition-none",
								statsOpen && "rotate-180",
							)}
						/>
					</ButtonIcon>
				</div>
			</div>

			{statsOpen && (
				<Skeleton name="market-stats" loading={isLoading}>
					<div className="grid grid-cols-4 gap-3 px-3 pb-3">
						<Stat label={overviewText.LABEL_ORACLE} value={formatUSD(selectedMarket?.oraclePx)} />
						<Stat
							label={overviewText.LABEL_VOLUME}
							value={formatUSD(selectedMarket?.dayNtlVlm, { notation: "compact", compactDisplay: "short" })}
						/>
						<Stat
							label={overviewText.LABEL_OPEN_INTEREST}
							value={formatUSD(oiUsd, { notation: "compact", compactDisplay: "short" })}
						/>
						<div className="flex min-w-0 flex-col gap-1">
							<span className="flex items-center gap-1 text-2xs uppercase tracking-micro text-fg-muted">
								<FireIcon className={cn("size-3", getValueColorClass(fundingNum))} />
								{t`Funding`}
							</span>
							<span className={cn("text-xs tabular-nums", getValueColorClass(fundingNum))}>
								{formatPercent(fundingNum, { minimumFractionDigits: 4, signDisplay: "exceptZero" })}
							</span>
						</div>
					</div>
				</Skeleton>
			)}
		</div>
	);
}

function Stat({ label, value }: { label: string; value: string }) {
	return (
		<div className="flex min-w-0 flex-col gap-1">
			<span className="truncate text-2xs uppercase tracking-micro text-fg-muted">{label}</span>
			<span className="truncate text-xs tabular-nums text-fg">{value}</span>
		</div>
	);
}
