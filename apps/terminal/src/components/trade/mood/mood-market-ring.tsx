import { Button, Drawer, DrawerClose, DrawerContent, DrawerTrigger } from "@hypeterminal/ui";
import { useLingui } from "@lingui/react/macro";
import { CaretDownIcon, CaretLeftIcon, CaretRightIcon, RobotIcon, XIcon } from "@phosphor-icons/react";
import { useLayoutEffect, useRef, useState } from "react";
import { Breadcrumb } from "@/components/ui/breadcrumb";
import { cn } from "@/lib/cn";
import { useMarketsInfo } from "@/lib/hyperliquid";
import type { PoolTrader } from "@/lib/mood/pool";
import {
	coinName,
	compactUsd,
	MOOD_DEADBAND,
	MOOD_POOL_SIZE,
	type MoodCoin,
	type MoodSignal,
	moodColor,
	moodLabel,
	shortAddress,
	signedScore,
	targetWeight,
} from "@/lib/mood/signal";
import { useExchangeScope } from "@/providers/exchange-scope";
import { useMarketActions } from "@/stores/use-market-store";
import { MoodMarketStepper } from "./mood-back-nav";
import { MoodHeroGauge } from "./mood-hero-gauge";
import { MoodMark, ThinBar } from "./mood-parts";
import { MoodTraderPage, MoodTradersCard, MoodTradersPage } from "./mood-traders";

interface Props {
	signal: MoodSignal;
	coin: MoodCoin | undefined;
	marketName: string;
	score: number | null;
	pool: PoolTrader[] | undefined;
	selected: ReadonlySet<string>;
}

type Tab = "market" | "all";
type Page = { kind: "edit" } | { kind: "trader"; usr: string } | null;

export function MoodMarketRing({ signal, coin, marketName, score, pool, selected }: Props) {
	const { t } = useLingui();
	const [chosenTab, setTab] = useState<Tab | null>(null);
	const tab: Tab = chosenTab ?? (coin ? "market" : "all");
	const [focus, setFocus] = useState<string | null>(null);
	const [dir, setDir] = useState<0 | 1 | -1>(0);
	const [page, setPage] = useState<Page>(null);
	const scroller = useRef<HTMLDivElement>(null);
	const s = score ?? 0;
	const shown = focus ? signal.coins.find((c) => c.coin === focus) : coin;
	const shownName = shown ? coinName(shown.coin) : coinName(marketName);
	const shownScore = focus ? (shown?.score ?? 0) : s;
	const updated = new Date(signal.now).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
	const order = [...signal.coins].sort((a, b) => b.score - a.score);
	const index = order.findIndex((c) => c.coin === focus);
	function go(next: { tab: Tab; focus: string | null }, direction: 1 | -1) {
		setDir(direction);
		setPage(null);
		setTab(next.tab);
		setFocus(next.focus);
		scroller.current?.scrollTo({ top: 0 });
	}
	function backToAll() {
		go({ tab: "all", focus: null }, -1);
	}
	function step(d: -1 | 1) {
		const next = order[index + d];
		if (next) go({ tab: "market", focus: next.coin }, d);
	}
	function openPage(next: Page, direction: 1 | -1) {
		setDir(direction);
		setPage(next);
		scroller.current?.scrollTo({ top: 0 });
	}
	const pageTrader = page?.kind === "trader" ? pool?.find((t) => t.usr === page.usr) : undefined;
	const pageTitle = pageTrader ? pageTrader.name : "Edit traders";
	const pageKey = page?.kind === "trader" ? page.usr : (page?.kind ?? "");
	const sentiment = {
		"Strong bullish": t`Strong bullish`,
		Bullish: t`Bullish`,
		Neutral: t`Neutral`,
		Bearish: t`Bearish`,
		"Strong bearish": t`Strong bearish`,
	};
	const focused = focus !== null && tab === "market";
	return (
		<Drawer
			side="right"
			onOpenChange={(open) => {
				if (open) return;
				setFocus(null);
				setTab(null);
				setDir(0);
				setPage(null);
			}}
		>
			<DrawerTrigger className="flex shrink-0 items-center gap-2.5 rounded-4 px-2 py-1 transition-colors hover:bg-fill-hover">
				<MoodMark score={s} size={24} />
				<span className="text-left">
					<span className="block text-2xs text-fg-muted">{t`Mood`}</span>
					<span className="block text-xs tabular-nums" style={{ color: score === null ? undefined : moodColor(s) }}>
						{score === null ? t`No pool data` : `${signedScore(s)} ${sentiment[moodLabel(s)]}`}
					</span>
				</span>
			</DrawerTrigger>
			<DrawerContent className="w-[420px] overflow-hidden bg-background">
				<div className="flex h-14 flex-none items-center gap-3 bg-overlay px-4">
					{page ? (
						<PageHeader
							key={page.kind === "trader" ? page.usr : "edit"}
							title={pageTitle}
							onBack={() => openPage(page.kind === "trader" ? { kind: "edit" } : null, -1)}
						/>
					) : (
						<div className="min-w-0 flex-1">
							{focused ? (
								<div key="back" className="mood-fade-in">
									<Breadcrumb parent="All markets" current={shownName} onBack={backToAll} />
								</div>
							) : (
								<div key="title" className="mood-fade-in">
									<div className="text-sm font-medium">Mood</div>
									<div className="text-2xs text-fg-muted">Updated {updated}</div>
								</div>
							)}
						</div>
					)}
					{page ? null : focused ? (
						<div key="stepper" className="mood-fade-in">
							<MoodMarketStepper index={index} total={order.length} onStep={step} />
						</div>
					) : (
						<div key="tabs" className="mood-fade-in">
							<TabSwitch
								market={coinName(marketName)}
								tab={tab}
								onChange={(t) => go({ tab: t, focus: null }, t === "all" ? 1 : -1)}
							/>
						</div>
					)}
					<DrawerClose
						className="grid size-8 place-items-center rounded-8 text-fg-muted transition-colors hover:bg-fill-hover hover:text-fg"
						aria-label="Close"
					>
						<XIcon className="size-4" />
					</DrawerClose>
				</div>
				<div ref={scroller} className="mt-0.5 flex-1 overflow-x-hidden overflow-y-auto">
					<div key={`${tab}:${focus ?? ""}:${pageKey}`} className={cn("flex min-h-full flex-col", viewClass(dir))}>
						{page && shown && pool ? (
							<PageBody
								page={page}
								pool={pool}
								coin={shown}
								name={shownName}
								selected={selected}
								onOpen={(usr) => openPage({ kind: "trader", usr }, 1)}
							/>
						) : tab === "market" ? (
							<MarketTab
								coin={shown}
								name={shownName}
								score={shownScore}
								pool={pool}
								selected={selected}
								onEdit={() => openPage({ kind: "edit" }, 1)}
							/>
						) : (
							<AllTab
								signal={signal}
								current={coin?.coin}
								onPick={(c) => go({ tab: "market", focus: c === coin?.coin ? null : c }, 1)}
							/>
						)}
					</div>
				</div>
				{focused && !page && shown && <TradeMarketBar coin={shown.coin} />}
			</DrawerContent>
		</Drawer>
	);
}

function TradeMarketBar({ coin }: { coin: string }) {
	const { getMarketInfo } = useMarketsInfo();
	const { scope } = useExchangeScope();
	const { setSelectedMarket } = useMarketActions();
	const market = getMarketInfo(coin);
	if (!market) return null;
	const name = market.name;
	return (
		<div key={coin} className="mood-fade-in flex-none bg-overlay p-4">
			<DrawerClose
				onClick={() => setSelectedMarket(scope, name)}
				render={<Button variant="filled" intent="brand" size="lg" className="w-full text-sm font-semibold" />}
			>
				Trade {coinName(coin)}
			</DrawerClose>
		</div>
	);
}

function TabSwitch({ market, tab, onChange }: { market: string; tab: Tab; onChange: (tab: Tab) => void }) {
	const refs = useRef<Record<Tab, HTMLButtonElement | null>>({ market: null, all: null });
	const [thumb, setThumb] = useState<{ left: number; width: number } | null>(null);
	useLayoutEffect(() => {
		const el = refs.current[tab];
		if (el) setThumb({ left: el.offsetLeft, width: el.offsetWidth });
	}, [tab, market]);
	return (
		<div className="relative flex rounded-4 bg-control p-0.5">
			{thumb && (
				<span
					className="absolute top-0.5 bottom-0.5 rounded-4 bg-control-hover transition-[left,width] duration-300 ease-[cubic-bezier(0.23,1,0.32,1)]"
					style={{ left: thumb.left, width: thumb.width }}
				/>
			)}
			{(["market", "all"] as const).map((t) => (
				<button
					key={t}
					ref={(el) => {
						refs.current[t] = el;
					}}
					type="button"
					onClick={() => onChange(t)}
					className={cn(
						"relative h-7 rounded-4 px-3 text-xs transition-colors",
						tab === t ? "font-medium text-fg" : "text-fg-muted hover:text-fg",
						!thumb && tab === t && "bg-control-hover",
					)}
				>
					{t === "market" ? market : "All markets"}
				</button>
			))}
		</div>
	);
}

interface MarketTabProps {
	coin: MoodCoin | undefined;
	name: string;
	score: number;
	pool: PoolTrader[] | undefined;
	selected: ReadonlySet<string>;
	onEdit: () => void;
}

function MarketTab({ coin, name, score, pool, selected, onEdit }: MarketTabProps) {
	if (!coin) {
		return (
			<div className="flex-1 bg-overlay p-5 text-center">
				<div className="text-sm font-medium">No pool data for {name}</div>
				<p className="mt-1 text-xs text-fg-muted">
					The {MOOD_POOL_SIZE} traders do not hold or trade {name}. Open All markets to see the markets they trade.
				</p>
			</div>
		);
	}
	const first = coin.history[0]?.[1] ?? coin.score;
	const delta = coin.score - first;
	const holders = coin.tradersLong + coin.tradersShort;
	const counted = pool?.filter((t) => selected.has(t.usr)).length ?? 0;
	const custom = !!pool?.length && counted < pool.length;
	return (
		<div className="flex flex-1 flex-col gap-0.5">
			<section className="bg-overlay px-4 py-6">
				<MoodHeroGauge score={score} name={name} />
			</section>
			<div className="flex h-9 flex-none items-center justify-between bg-overlay px-4 text-xs text-fg-muted tabular-nums">
				{custom ? (
					<span>
						From your {counted} of {pool?.length} traders
					</span>
				) : (
					<>
						<span>Change in 24h</span>
						<span style={{ color: moodColor(delta * 3) }}>{signedScore(delta)}</span>
					</>
				)}
			</div>

			{pool?.length ? (
				<MoodTradersCard pool={pool} coin={coin.coin} selected={selected} onEdit={onEdit}>
					{coin.dominant && coin.dominant.share >= 0.4 && (
						<div className="mt-3 flex items-center justify-between text-2xs text-fg-muted">
							<span>Largest trader</span>
							<span className="tabular-nums">
								<span className="text-fg-secondary">{shortAddress(coin.dominant.usr)}</span>,{" "}
								{Math.round(coin.dominant.share * 100)}% of exposure
							</span>
						</div>
					)}
				</MoodTradersCard>
			) : (
				<section className="bg-overlay p-4">
					<SectionTitle
						aside={
							<span className="tabular-nums">
								<span className="text-market-up">{coin.tradersLong} long</span>
								<span className="ml-2 text-market-down">{coin.tradersShort} short</span>
								<span className="ml-2 text-fg-muted">{MOOD_POOL_SIZE - holders} flat</span>
							</span>
						}
					>
						The {MOOD_POOL_SIZE} traders
					</SectionTitle>
					<TraderPips long={coin.tradersLong} short={coin.tradersShort} />
					{coin.dominant && coin.dominant.share >= 0.4 && (
						<div className="mt-3 flex items-center justify-between text-2xs text-fg-muted">
							<span>Largest trader</span>
							<span className="tabular-nums">
								<span className="text-fg-secondary">{shortAddress(coin.dominant.usr)}</span>,{" "}
								{Math.round(coin.dominant.share * 100)}% of exposure
							</span>
						</div>
					)}
				</section>
			)}

			<AutoTraderCard score={coin.score} name={name} />

			<ScoreBreakdown>
				<Driver
					label="Positions"
					weight={0.6}
					value={coin.posScore}
					detail={<NotionalSplit long={coin.long} short={coin.short} />}
				/>
				<div className="my-3 h-px bg-stroke-faint" />
				<Driver
					label="Order flow 24h"
					weight={0.4}
					value={coin.flowScore}
					detail={
						<div className="text-2xs text-fg-muted">
							Net {coin.flow24h < 0 ? "sold" : "bought"}{" "}
							<span className="text-fg-secondary tabular-nums">{compactUsd(Math.abs(coin.flow24h))}</span> in 24h,{" "}
							<span className="text-fg-secondary tabular-nums">{compactUsd(Math.abs(coin.flow1h))}</span> in the last
							hour
						</div>
					}
				/>
				<div className="mt-4 flex items-center justify-between rounded-8 bg-control px-3 py-2 text-xs">
					<span className="text-fg-muted tabular-nums">
						{signedScore(coin.posScore)} × 0.6 + {signedScore(coin.flowScore)} × 0.4
					</span>
					<span className="font-semibold tabular-nums" style={{ color: moodColor(coin.score) }}>
						= {signedScore(coin.score)}
					</span>
				</div>
			</ScoreBreakdown>
		</div>
	);
}

function PageHeader({ title, onBack }: { title: string; onBack: () => void }) {
	return (
		<div className="mood-fade-in flex min-w-0 flex-1 items-center gap-2">
			<button
				type="button"
				onClick={onBack}
				aria-label="Back"
				className="grid size-8 flex-none place-items-center rounded-4 bg-control transition-colors hover:bg-control-hover"
			>
				<CaretLeftIcon weight="bold" className="size-3.5" />
			</button>
			<span className="min-w-0 flex-1 truncate text-sm font-medium">{title}</span>
		</div>
	);
}

interface PageBodyProps {
	page: NonNullable<Page>;
	pool: PoolTrader[];
	coin: MoodCoin;
	name: string;
	selected: ReadonlySet<string>;
	onOpen: (usr: string) => void;
}

function PageBody({ page, pool, coin, name, selected, onOpen }: PageBodyProps) {
	if (page.kind === "edit") {
		return (
			<MoodTradersPage
				pool={pool}
				coin={coin.coin}
				name={name}
				selected={selected}
				score={coin.score}
				onOpen={onOpen}
			/>
		);
	}
	const t = pool.find((x) => x.usr === page.usr);
	if (!t) return null;
	return <MoodTraderPage t={t} coin={coin.coin} name={name} on={selected.has(t.usr)} />;
}

function ScoreBreakdown({ children }: { children: React.ReactNode }) {
	const [open, setOpen] = useState(false);
	return (
		<section className="flex-1 bg-overlay">
			<button
				type="button"
				onClick={() => setOpen(!open)}
				aria-expanded={open}
				className="group flex w-full items-center gap-2 rounded-12 p-4 text-left text-xs"
			>
				<span className="flex-1 font-medium">How the score is built</span>
				<span className="text-2xs text-fg-muted transition-colors group-hover:text-fg-secondary">
					Positions 60%, flow 40%
				</span>
				<CaretDownIcon
					className={cn(
						"size-3.5 text-fg-muted transition-[transform,color] duration-200 group-hover:text-fg",
						open && "rotate-180",
					)}
				/>
			</button>
			<div
				className={cn(
					"grid transition-[grid-template-rows] duration-300 ease-out",
					open ? "grid-rows-[1fr]" : "grid-rows-[0fr]",
				)}
			>
				<div className="overflow-hidden">
					<div className="px-4 pb-4">{children}</div>
				</div>
			</div>
		</section>
	);
}

function SectionTitle({ children, aside }: { children: React.ReactNode; aside?: React.ReactNode }) {
	return (
		<div className="mb-3 flex items-baseline justify-between gap-2 text-xs">
			<span className="font-medium text-fg">{children}</span>
			{aside && <span className="text-2xs">{aside}</span>}
		</div>
	);
}

function Driver({
	label,
	weight,
	value,
	detail,
}: {
	label: string;
	weight: number;
	value: number;
	detail: React.ReactNode;
}) {
	return (
		<div>
			<div className="flex items-baseline justify-between text-xs">
				<span>
					<span className="text-fg-secondary">{label}</span>
					<span className="ml-1.5 text-2xs text-fg-muted">{Math.round(weight * 100)}% weight</span>
				</span>
				<span className="text-sm font-semibold tabular-nums" style={{ color: moodColor(value) }}>
					{signedScore(value)}
				</span>
			</div>
			<div className="mt-1.5">
				<ThinBar score={value} />
			</div>
			<div className="mt-2">{detail}</div>
		</div>
	);
}

function NotionalSplit({ long, short }: { long: number; short: number }) {
	const total = long + short || 1;
	const pl = (long / total) * 100;
	return (
		<div>
			<div className="flex h-0.5 gap-1">
				<div className="bg-market-up" style={{ width: `${pl}%` }} />
				<div className="flex-1 bg-market-down" />
			</div>
			<div className="mt-1.5 flex justify-between text-2xs tabular-nums">
				<span className="text-fg-muted">
					<span className="text-market-up">{compactUsd(long)}</span> long ({Math.round(pl)}%)
				</span>
				<span className="text-fg-muted">
					<span className="text-market-down">{compactUsd(short)}</span> short ({Math.round(100 - pl)}%)
				</span>
			</div>
		</div>
	);
}

function TraderPips({ long, short }: { long: number; short: number }) {
	return (
		<div className="flex flex-wrap gap-0.5">
			{Array.from({ length: MOOD_POOL_SIZE }, (_, i) => {
				const cls = i < long ? "bg-market-up" : i < long + short ? "bg-market-down" : "bg-control";
				// biome-ignore lint/suspicious/noArrayIndexKey: fixed-length decorative grid
				return <span key={i} className={cn("size-[5px]", cls)} />;
			})}
		</div>
	);
}

function AutoTraderCard({ score, name }: { score: number; name: string }) {
	const w = targetWeight(score);
	const pct = Math.abs(Math.round(w * 100));
	return (
		<section className="bg-overlay p-4">
			<SectionTitle aside={<span className="text-fg-muted">Weight = score ÷ 100</span>}>
				<span className="inline-flex items-center gap-1.5">
					<RobotIcon className="size-3.5 text-fg-muted" />
					Auto Trader target
				</span>
			</SectionTitle>
			<div className="flex items-baseline gap-1.5">
				<span className="text-sm font-medium tabular-nums" style={{ color: w === 0 ? undefined : moodColor(score) }}>
					{w === 0 ? "Flat" : `${w > 0 ? "Long" : "Short"} ${pct}%`}
				</span>
				<span className="text-xs text-fg-muted">
					{w === 0 ? `Score is inside ±${MOOD_DEADBAND}, so no ${name} position` : `of equity × leverage on ${name}`}
				</span>
			</div>
			<div className="mt-3">
				<ThinBar score={w * 100} band={MOOD_DEADBAND} />
			</div>
			<div className="mt-1.5 flex justify-between text-2xs tabular-nums text-fg-muted">
				<span>Short 100%</span>
				<span>Flat band ±{MOOD_DEADBAND}</span>
				<span>Long 100%</span>
			</div>
		</section>
	);
}

function AllTab({
	signal,
	current,
	onPick,
}: {
	signal: MoodSignal;
	current: string | undefined;
	onPick: (coin: string) => void;
}) {
	const { overall } = signal;
	const sorted = [...signal.coins].sort((a, b) => b.score - a.score);
	return (
		<div className="flex flex-1 flex-col gap-0.5">
			<section className="relative overflow-hidden bg-overlay p-4">
				<div className="relative flex items-center gap-4">
					<MoodMark score={overall.score} size={48} />
					<div className="min-w-0 flex-1">
						<div className="text-xs text-fg-muted">All markets</div>
						<div className="flex items-baseline gap-2 text-base font-medium">
							<span className="tabular-nums" style={{ color: moodColor(overall.score) }}>
								{signedScore(overall.score)}
							</span>
							{moodLabel(overall.score)}
						</div>
						<div className="text-2xs text-fg-muted">Mean of {signal.coins.length} markets, weighted by 24h volume</div>
					</div>
				</div>
				<div className="mt-4 flex h-0.5 gap-1">
					<div className="bg-market-up" style={{ flex: overall.bullish }} />
					<div className="bg-fg-muted" style={{ flex: overall.neutral }} />
					<div className="bg-market-down" style={{ flex: overall.bearish }} />
				</div>
				<div className="relative mt-1.5 flex justify-between text-2xs tabular-nums text-fg-muted">
					<span>
						<span className="text-market-up">{overall.bullish}</span> bullish
					</span>
					<span>{overall.neutral} neutral</span>
					<span>
						<span className="text-market-down">{overall.bearish}</span> bearish
					</span>
				</div>
			</section>

			<section className="flex-1 bg-overlay py-1.5">
				{sorted.map((c) => (
					<button
						key={c.coin}
						type="button"
						onClick={() => onPick(c.coin)}
						className={cn(
							"group grid w-full grid-cols-[76px_1fr_36px_12px] items-center gap-3 px-4 py-2 text-left transition-colors hover:bg-fill-hover",
							c.coin === current && "bg-control",
						)}
					>
						<span className="flex items-center gap-1.5 truncate text-xs font-medium">
							{coinName(c.coin)}
							{c.coin === current && <span className="size-1 flex-none bg-fg" />}
						</span>
						<ThinBar score={c.score} />
						<span className="text-right text-xs font-medium tabular-nums" style={{ color: moodColor(c.score) }}>
							{signedScore(c.score)}
						</span>
						<CaretRightIcon className="size-3 text-fg-muted opacity-0 transition-opacity group-hover:opacity-100" />
					</button>
				))}
			</section>
		</div>
	);
}

function viewClass(dir: 0 | 1 | -1) {
	if (dir === 1) return "mood-view-next";
	if (dir === -1) return "mood-view-prev";
	return undefined;
}
