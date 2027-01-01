import { Tabs, TabsList, TabsTrigger } from "@hypeterminal/ui";
import { t } from "@lingui/core/macro";
import { ClientOnly } from "@tanstack/react-router";
import { Suspense, useState } from "react";
import { getPositionDex } from "@/domain/market";
import { useIntentScriptLoader } from "@/hooks/ui/use-intent-script-loader";
import { TRADINGVIEW_SCRIPT_SRC } from "@/lib/chart/load-tradingview";
import { cn } from "@/lib/cn";
import { useSelectedMarketInfo } from "@/lib/hyperliquid";
import { createLazyComponent } from "@/lib/lazy";
import { useRenderCommitTrack } from "@/lib/performance/render-profile";
import { getMarketPriceDecimals } from "@/lib/trade/price-decimals";
import { useTheme } from "@/stores/use-global-settings-store";
import { ChartCover } from "./chart-cover";
import { KLINE_PLOT_CLASS, TRADINGVIEW_PLOT_CLASS } from "./constants";
import { FundingChart } from "./funding-chart";

const TradingViewChart = createLazyComponent(() => import("./tradingview-chart"), "TradingViewChart");
const KlineChart = createLazyComponent(() => import("./kline-chart"), "KlineChart");

type ChartView = "price" | "funding";
type ChartType = "default" | "tradingview";

export function ChartPanel({ yAxisInside = false }: { yAxisInside?: boolean } = {}) {
	useRenderCommitTrack("chart");
	const theme = useTheme();
	const { data: selectedMarket } = useSelectedMarketInfo();
	const [chartType, setChartType] = useState<ChartType>("tradingview");
	const [chosenView, setView] = useState<ChartView>("price");
	const hasFunding = !yAxisInside && !!selectedMarket && selectedMarket.kind !== "spot";
	const view = hasFunding ? chosenView : "price";
	const chartTheme = theme === "dark" ? "dark" : "light";
	const { intentHandlers: tradingViewIntentHandlers } = useIntentScriptLoader({
		src: TRADINGVIEW_SCRIPT_SRC,
		isReady: () => typeof window !== "undefined" && Boolean(window.TradingView),
		onIntent: () => TradingViewChart.preload?.(),
	});

	return (
		<div className="h-full flex flex-col overflow-hidden">
			{hasFunding && (
				<Tabs value={view} onValueChange={setView} variant="underline" className="shrink-0">
					<TabsList className="h-9 gap-4 px-3">
						<TabsTrigger value="price" className="h-full p-0">
							{t`Chart`}
						</TabsTrigger>
						<TabsTrigger value="funding" className="h-full p-0">
							{t`Funding`}
						</TabsTrigger>
					</TabsList>
				</Tabs>
			)}
			{view === "funding" && selectedMarket && (
				<div className="min-h-0 flex-1">
					<FundingChart key={selectedMarket.name} coin={selectedMarket.name} />
				</div>
			)}
			<div className={cn("min-h-0 flex-1", view === "funding" && "hidden")}>
				{chartType === "default" && selectedMarket && (
					<ClientOnly>
						<Suspense fallback={<ChartLoadingFallback plotClassName={KLINE_PLOT_CLASS} />}>
							<KlineChart
								yAxisInside={yAxisInside}
								symbol={selectedMarket.name}
								positionDex={getPositionDex(selectedMarket)}
								priceDecimals={getMarketPriceDecimals(
									selectedMarket.markPx,
									selectedMarket.szDecimals,
									selectedMarket.kind === "spot",
								)}
								theme={chartTheme}
								onChartSourceChange={setChartType}
								tradingViewIntentHandlers={tradingViewIntentHandlers}
							/>
						</Suspense>
					</ClientOnly>
				)}
				{chartType === "tradingview" && selectedMarket && (
					<ClientOnly>
						<Suspense fallback={<ChartLoadingFallback plotClassName={TRADINGVIEW_PLOT_CLASS} />}>
							<TradingViewChart
								positionDex={getPositionDex(selectedMarket)}
								symbol={selectedMarket.name}
								theme={chartTheme}
								onSwitchToDefault={() => setChartType("default")}
							/>
						</Suspense>
					</ClientOnly>
				)}
			</div>
		</div>
	);
}

interface FallbackProps {
	plotClassName: string;
}

function ChartLoadingFallback({ plotClassName }: FallbackProps) {
	return (
		<div className="relative h-full w-full">
			<ChartCover loading framed={false} plotClassName={plotClassName} />
		</div>
	);
}
