import { useOrderbookSubscription } from "@hypeterminal/hl-react";
import { Dropdown, Tabs, TabsContent, TabsList, TabsTrigger, Tooltip, tooltipUnderlineClass } from "@hypeterminal/ui";
import { useLingui } from "@lingui/react/macro";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { getBaseQuoteFromPairName, getPercent } from "@/domain/market";
import { getMidPx } from "@/hooks/trade/use-default-limit-price";
import { formatNumber, szDecimalsToPriceDecimals } from "@/lib/format";
import { useSelectedMarketInfo } from "@/lib/hyperliquid";
import { useRenderCommitTrack } from "@/lib/performance/render-profile";
import { toNumber } from "@/lib/trade/numbers";
import {
	getMaxTotal,
	getPriceGroupingKey,
	getPriceGroupingOptions,
	getSpreadInfo,
	ORDERBOOK_DEPTH_OPTIONS,
	type OrderbookDepth,
	processLevels,
	withQuoteTotals,
} from "@/lib/trade/orderbook";
import {
	type BookHover,
	getBookHoverAnchor,
	getBookHoverStats,
	getHoveredLevel,
	isLevelInHover,
} from "@/lib/trade/orderbook-hover";
import { useGlobalSettings, useGlobalSettingsActions } from "@/stores/use-global-settings-store";
import { BookMidPrice } from "./book-mid-price";
import { OrderbookHoverCard } from "./orderbook-hover-card";
import { OrderbookRow } from "./orderbook-row";
import { TradesPanel } from "./trades-panel";

const BOOK_SLOTS = Array.from({ length: 20 }, (_, slot) => `empty-${slot}`);

const TEXT_TAB = "h-full px-0 py-0";

const HEADER_ROW_CLASS = "grid h-6 shrink-0 grid-cols-[4fr_5fr_5fr] items-center gap-2 px-3 text-2xs text-fg-muted";

export function OrderbookPanel() {
	const { t } = useLingui();
	useRenderCommitTrack("orderbook");
	const [depth, setDepth] = useState<OrderbookDepth>(15);
	const fast = true;
	const [selectedOptionKey, setSelectedOptionKey] = useState<string | null>(null);
	const { showOrderbookInQuote } = useGlobalSettings();
	const { setShowOrderbookInQuote } = useGlobalSettingsActions();

	const [tab, setTab] = useState("book");
	const [pointer, setHover] = useState<BookHover | null>(null);
	const bookRef = useRef<HTMLElement>(null);

	const { data: selectedMarket } = useSelectedMarketInfo();
	const markPx = toNumber(selectedMarket?.markPx);
	const priceGroupingOptions = useMemo(() => getPriceGroupingOptions(markPx ?? undefined), [markPx]);
	const selectedOption = useMemo(
		() => priceGroupingOptions.find((option) => option.key === selectedOptionKey) ?? priceGroupingOptions[0] ?? null,
		[priceGroupingOptions, selectedOptionKey],
	);
	const subscriptionParams = useMemo(
		() => ({
			coin: selectedMarket?.name ?? "",
			fast,
			nSigFigs: selectedOption?.nSigFigs ?? 5,
			mantissa: selectedOption?.mantissa,
		}),
		[selectedMarket?.name, selectedOption?.mantissa, selectedOption?.nSigFigs],
	);

	const { data: orderbook } = useOrderbookSubscription(subscriptionParams, !!selectedMarket?.name && tab === "book");

	const { baseToken, quoteToken } = useMemo(() => {
		if (!selectedMarket) return { baseToken: "", quoteToken: "" };
		return getBaseQuoteFromPairName(selectedMarket.pairName, selectedMarket.kind);
	}, [selectedMarket]);

	const bids = useMemo(() => withQuoteTotals(processLevels(orderbook?.levels[0], depth)), [orderbook?.levels, depth]);
	const asks = useMemo(() => withQuoteTotals(processLevels(orderbook?.levels[1], depth)), [orderbook?.levels, depth]);
	const asksReversed = useMemo(() => {
		const reversed = new Array(depth);
		for (let i = 0; i < depth; i += 1) {
			reversed[i] = asks[depth - 1 - i];
		}
		return reversed;
	}, [asks, depth]);
	const maxTotal = useMemo(() => getMaxTotal(bids, asks), [asks, bids]);
	const isFinestGrouping = selectedOption?.key === priceGroupingOptions[0]?.key;
	const mid = isFinestGrouping ? getSpreadInfo(bids, asks).mid : getMidPx(selectedMarket) || undefined;
	const spread = orderbook?.spread;
	const spreadPct = getPercent(spread, selectedMarket?.markPx);

	const szDecimals = selectedMarket?.szDecimals ?? 4;
	const priceDecimals = selectedOption?.decimals ?? szDecimalsToPriceDecimals(szDecimals);

	const displayAsset = showOrderbookInQuote ? quoteToken : baseToken;
	const unitItems = [baseToken, quoteToken].map((token, i) => ({
		label: token,
		active: (i === 1) === showOrderbookInQuote,
		onSelect: () => setShowOrderbookInQuote(i === 1),
	}));

	const hover = getHoveredLevel(pointer, asks, bids);
	const placeCard = useCallback(
		(card: HTMLDivElement | null) => {
			if (!card || !pointer) return;
			const { left, top } = getBookHoverAnchor(
				pointer,
				card.getBoundingClientRect(),
				window.innerWidth,
				window.innerHeight,
			);
			card.style.left = left + "px";
			card.style.top = top + "px";
		},
		[pointer],
	);
	useEffect(() => {
		if (!pointer) return;
		const clear = () => setHover(null);
		window.addEventListener("resize", clear);
		window.addEventListener("scroll", clear, true);
		return () => {
			window.removeEventListener("resize", clear);
			window.removeEventListener("scroll", clear, true);
		};
	}, [pointer]);
	const hoverStats = hover ? getBookHoverStats(hover.side === "ask" ? asks : bids, hover) : null;

	function handleBookHover(target: EventTarget) {
		const row = target instanceof Element ? target.closest<HTMLElement>("[data-book-price]") : null;
		if (!row || !bookRef.current || !window.matchMedia("(hover: hover)").matches) return setHover(null);
		const price = Number(row.dataset.bookPrice);
		const side = row.dataset.bookSide === "ask" ? "ask" : "bid";
		const index = (side === "ask" ? asks : bids).findIndex((level) => level.price === price);
		if (index < 0) return setHover(null);
		if (pointer?.side === side && pointer.index === index) return;
		const rect = row.getBoundingClientRect();
		const panel = bookRef.current.getBoundingClientRect();
		setHover({ side, index, center: rect.top + rect.height / 2, panelLeft: panel.left, panelRight: panel.right });
	}

	const groupingItems = priceGroupingOptions.map((option) => ({
		label: option.label,
		active: option.key === selectedOption?.key,
		onSelect: () => setSelectedOptionKey(getPriceGroupingKey(option)),
	}));

	const depthItems = ORDERBOOK_DEPTH_OPTIONS.map((levels) => ({
		label: t`${levels} levels`,
		active: levels === depth,
		onSelect: () => setDepth(levels),
	}));
	const depthLabel = depthItems.find((option) => option.active)?.label;

	return (
		<Tabs
			value={tab}
			onValueChange={setTab}
			variant="underline"
			className="flex h-full min-h-0 flex-col overflow-hidden"
		>
			<TabsList className="h-9 shrink-0 gap-4 px-3">
				<TabsTrigger value="book" className={TEXT_TAB}>
					{t`Order Book`}
				</TabsTrigger>
				<TabsTrigger value="trades" className={TEXT_TAB}>
					{t`Trades`}
				</TabsTrigger>
			</TabsList>

			<TabsContent value="book" className="flex min-h-0 flex-1 flex-col pt-0">
				<div className="flex h-6 shrink-0 items-center justify-between gap-2 px-3">
					<Dropdown
						triggerVariant="minimal"
						triggerAriaLabel={t`Price grouping`}
						trigger={<span className="tabular-nums">{selectedOption?.label ?? "—"}</span>}
						items={groupingItems}
						disabled={groupingItems.length === 0}
						align="start"
						triggerClassName="-ml-1 text-fg"
						popupClassName="min-w-28"
					/>
					<Dropdown
						triggerVariant="minimal"
						triggerAriaLabel={t`Size and total unit`}
						trigger={<span className="max-w-24 truncate">{displayAsset || "—"}</span>}
						items={unitItems}
						disabled={!baseToken}
						align="center"
						triggerClassName="text-fg"
						popupClassName="min-w-28"
					/>
					<Tooltip content={t`Live fast top of book with refreshed depth at every size.`} side="bottom">
						<span className="inline-flex">
							<Dropdown
								triggerVariant="minimal"
								triggerAriaLabel={t`Order book depth per side`}
								trigger={<span className={`whitespace-nowrap ${tooltipUnderlineClass}`}>{depthLabel}</span>}
								items={depthItems}
								align="end"
								triggerClassName="-mr-1 text-fg"
								popupClassName="min-w-28"
							/>
						</span>
					</Tooltip>
				</div>

				<div className={HEADER_ROW_CLASS}>
					<span className="min-w-0 truncate">{t`Price`}</span>
					<span className="min-w-0 truncate text-right">{displayAsset ? t`Size (${displayAsset})` : t`Size`}</span>
					<span className="min-w-0 truncate text-right">{displayAsset ? t`Total (${displayAsset})` : t`Total`}</span>
				</div>

				<section
					ref={bookRef}
					aria-label={t`Order book levels`}
					onMouseMove={(e) => handleBookHover(e.target)}
					onMouseLeave={() => setHover(null)}
					className="@container-size flex min-h-0 flex-1 flex-col overflow-hidden"
				>
					<section
						className="flex min-h-0 max-h-[round(down,calc(50cqh-16px),20px)] flex-1 flex-col-reverse overflow-y-auto [overflow-anchor:none]"
						aria-label={t`Ask levels`}
					>
						<div className="flex shrink-0 flex-col">
							{asksReversed.map((level, index) =>
								level ? (
									<OrderbookRow
										key={`ask-${level.price}`}
										level={level}
										side="ask"
										inHover={isLevelInHover(hover, "ask", level.price)}
										maxTotal={maxTotal}
										priceDecimals={priceDecimals}
										showInQuote={showOrderbookInQuote}
										szDecimals={szDecimals}
									/>
								) : (
									<div
										key={`ask-${BOOK_SLOTS[index]}`}
										data-book-placeholder="ask"
										className="h-5 shrink-0"
										aria-hidden="true"
									/>
								),
							)}
						</div>
					</section>

					<div
						data-slot="orderbook-spread"
						className="flex h-8 shrink-0 items-center justify-between gap-2 bg-band px-3 text-xs"
					>
						<BookMidPrice price={mid} decimals={priceDecimals} />
						<span className="flex min-w-0 items-center gap-1.5 whitespace-nowrap tabular-nums">
							<span className="font-sans text-fg-muted">{t`Spread`}</span>
							<span className="text-fg-secondary">
								{`${formatNumber(spread, priceDecimals)} (${formatNumber(spreadPct, 3)}%)`}
							</span>
						</span>
					</div>

					<section
						className="flex min-h-0 max-h-[round(down,calc(50cqh-16px),20px)] flex-1 flex-col overflow-y-auto [overflow-anchor:none]"
						aria-label={t`Bid levels`}
					>
						{Array.from({ length: depth }, (_, index) => {
							const level = bids[index];
							return level ? (
								<OrderbookRow
									key={`bid-${level.price}`}
									level={level}
									side="bid"
									inHover={isLevelInHover(hover, "bid", level.price)}
									maxTotal={maxTotal}
									priceDecimals={priceDecimals}
									showInQuote={showOrderbookInQuote}
									szDecimals={szDecimals}
								/>
							) : (
								<div
									key={`bid-${BOOK_SLOTS[index]}`}
									data-book-placeholder="bid"
									className="h-5 shrink-0"
									aria-hidden="true"
								/>
							);
						})}
					</section>
				</section>
				{hover &&
					hoverStats &&
					createPortal(
						<div
							className="pointer-events-none fixed z-50 w-max max-w-[100vw] max-h-[100vh] overflow-hidden"
							ref={placeCard}
						>
							<OrderbookHoverCard
								stats={hoverStats}
								baseToken={baseToken}
								quoteToken={quoteToken}
								priceDecimals={priceDecimals}
								szDecimals={szDecimals}
							/>
						</div>,
						document.body,
					)}
			</TabsContent>

			<TabsContent value="trades" className="flex min-h-0 flex-1 flex-col pt-0">
				<TradesPanel key={selectedMarket?.name} priceDecimals={priceDecimals} />
			</TabsContent>
		</Tabs>
	);
}
