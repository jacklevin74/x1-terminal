import { ButtonIcon } from "@hypeterminal/ui";
import { useLingui } from "@lingui/react/macro";
import { CaretDownIcon, FireIcon } from "@phosphor-icons/react";
import { Skeleton } from "boneyard-js/react";
import { useState } from "react";
import { get24hChange, getOiUsd } from "@/domain/market";
import { useTickFlash } from "@/hooks/ui/use-tick-flash";
import { cn } from "@/lib/cn";
import { formatPercent, formatPrice, formatUSD } from "@/lib/format";
import { useSelectedMarketInfo } from "@/lib/hyperliquid";
import { toBig } from "@/lib/trade/numbers";
import { getMarketPriceDecimals } from "@/lib/trade/price-decimals";
import { getValueColorClass } from "@/lib/ui/value-color";
import { useExchangeScope } from "@/providers/exchange-scope";
import { useMarketActions } from "@/stores/use-market-store";
import { TokenSelector } from "../chart/token-selector";

interface Props {
	className?: string;
}

export function MobileMarketBar({ className }: Props) {
	const { t } = useLingui();
	const [statsOpen, setStatsOpen] = useState(false);
	const { data: selectedMarket, isLoading } = useSelectedMarketInfo();
	const { scope } = useExchangeScope();
	const { setSelectedMarket } = useMarketActions();

	const fundingNum = toBig(selectedMarket?.funding)?.toNumber() ?? 0;
	const markPx = selectedMarket?.markPx;
	const priceDecimals = getMarketPriceDecimals(markPx, selectedMarket?.szDecimals, selectedMarket?.kind === "spot");
	const change24h = get24hChange(selectedMarket?.prevDayPx, selectedMarket?.markPx);
	const oiUsd = getOiUsd(selectedMarket?.openInterest, selectedMarket?.markPx);
	const priceRef = useTickFlash<HTMLDivElement>(markPx, selectedMarket?.name ?? "");

	return (
		<div className={cn("shrink-0 bg-canvas", className)}>
			<div className="h-12 pl-3 pr-1 flex items-center justify-between gap-2">
				<TokenSelector
					selectedMarket={selectedMarket}
					onValueChange={(marketName: string) => setSelectedMarket(scope, marketName)}
				/>
				<div className="flex shrink-0 items-center gap-1">
					<Skeleton name="market-price" loading={isLoading}>
						<div className="flex items-baseline gap-2">
							<div ref={priceRef} className="text-base font-medium tabular-nums text-fg">
								{formatPrice(markPx ?? null, { decimals: priceDecimals, trimZeros: false })}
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
						<Stat
							label={t`Oracle`}
							value={formatPrice(selectedMarket?.oraclePx, { decimals: priceDecimals, trimZeros: false })}
						/>
						<Stat
							label={t`Volume`}
							value={formatUSD(selectedMarket?.dayNtlVlm, { notation: "compact", compactDisplay: "short" })}
						/>
						<Stat label={t`Open Interest`} value={formatUSD(oiUsd, { notation: "compact", compactDisplay: "short" })} />
						<div className="flex min-w-0 flex-col gap-1">
							<span className="flex items-center gap-1 text-2xs text-fg-muted">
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
			<span className="truncate text-2xs text-fg-muted">{label}</span>
			<span className="truncate text-xs tabular-nums text-fg">{value}</span>
		</div>
	);
}
