import { Button } from "@hypeterminal/ui";
import type { ReactNode } from "react";
import { cn } from "@/lib/cn";
import { ConsistencyChart } from "./consistency-chart";
import {
	count,
	type DegenParts,
	type DirTrader,
	degenLabel,
	hypeSide,
	MOOD_MARKET,
	pnlTone,
	tradesText,
	usd,
	WINDOW_LABEL,
	type Window,
} from "./data";
import { EnterKeyframes } from "./enter-keyframes";
import { Identicon } from "./identicon";

const WINDOWS: Window[] = ["d7", "d30", "all"];

const PART_LABEL: Record<keyof DegenParts, string> = {
	size: "Position size",
	leverage: "Leverage",
	swing: "Biggest swing",
	concentration: "PNL in one period",
	fewTrades: "Few trades",
};

interface Props {
	t: DirTrader;
	actionLabel: string;
	actionDisabled?: boolean;
	onAction: () => void;
}

export function TraderDetail({ t, actionLabel, actionDisabled, onAction }: Props) {
	return (
		<div className="@container flex max-h-full min-h-0 flex-1 animate-[auto-copy-in_160ms_ease-out] flex-col">
			<EnterKeyframes />
			<div className="flex h-14 shrink-0 items-center gap-3 border-b border-stroke-weak px-4 @md:px-5">
				<Identicon id={t.id} className="size-8" />
				<span className="flex min-w-0 flex-1 flex-col">
					<span className="truncate text-sm font-medium">{t.name}</span>
					<span className="truncate text-2xs text-fg-muted">{t.style ?? `${t.id.slice(0, 10)}…${t.id.slice(-6)}`}</span>
				</span>
			</div>
			<div className="grid shrink-0 grid-cols-4 border-b border-stroke-weak">
				<span className="flex min-w-0 flex-col gap-1 px-3 py-3 @md:px-5">
					<Micro>Equity</Micro>
					<span className="truncate text-sm font-medium tabular-nums">{usd(t.equity)}</span>
				</span>
				{WINDOWS.map((w) => (
					<span key={w} className="flex min-w-0 flex-col gap-1 border-l border-stroke-weak px-3 py-3 @md:px-5">
						<Micro>PNL {w === "all" ? "all" : WINDOW_LABEL[w]}</Micro>
						<span className={cn("truncate text-sm font-medium tabular-nums", pnlTone(t.pnl[w]))}>
							{usd(t.pnl[w], true)}
						</span>
					</span>
				))}
			</div>
			<div className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto overscroll-contain px-4 py-4 @md:px-5">
				<ConsistencyChart t={t} />
				<div className="grid grid-cols-1 gap-6 @md:grid-cols-2">
					<div className="flex flex-col gap-1">
						<span className="flex items-baseline justify-between">
							<Micro>Degen score</Micro>
							<span className="text-xs tabular-nums">
								{t.degen} <span className="text-fg-muted">{degenLabel(t.degen)}</span>
							</span>
						</span>
						{(Object.keys(PART_LABEL) as (keyof DegenParts)[]).map((k) => {
							const v = t.degenParts[k];
							return (
								<span key={k} className="grid h-6 grid-cols-[110px_1fr_32px] items-center gap-2 text-xs">
									<span className="text-fg-muted">{PART_LABEL[k]}</span>
									<Meter value={v} />
									<span className="text-right tabular-nums">{v === null ? "n/a" : Math.round(v * 100)}</span>
								</span>
							);
						})}
					</div>
					<div className="flex flex-col gap-1">
						<Micro>Activity</Micro>
						<Line label="Trades a day (14d)" value={tradesText(t)} />
						<Line label="Max leverage" value={t.maxLev === null ? "n/a" : `${t.maxLev}x`} />
						<Line label={`Side ${MOOD_MARKET}`} value={hypeSide(t.id) ?? "None"} />
						<Line label="Followers (example)" value={count(t.followers)} />
					</div>
				</div>
				{t.positions.length > 0 && (
					<div className="flex flex-col gap-1">
						<Micro>Open positions ({t.positions.length})</Micro>
						{t.positions.slice(0, 4).map((p) => (
							<span key={p.coin} className="grid h-6 grid-cols-[1fr_48px_72px_72px] items-center text-xs tabular-nums">
								<span className="truncate">{p.coin.replace(/^xyz:/, "")}</span>
								<span className={p.szi > 0 ? "text-market-up" : "text-market-down"}>
									{p.szi > 0 ? "Long" : "Short"}
								</span>
								<span className="text-right">{usd(p.ntl)}</span>
								<span className="text-right text-fg-muted">{p.lev}</span>
							</span>
						))}
					</div>
				)}
			</div>
			<div className="shrink-0 border-t border-stroke-weak p-4">
				<Button
					variant="filled"
					intent="brand"
					size="md"
					className="w-full"
					disabled={actionDisabled}
					onClick={onAction}
				>
					{actionLabel}
				</Button>
			</div>
		</div>
	);
}

function Micro({ children }: { children: ReactNode }) {
	return <span className="truncate text-2xs tracking-micro text-fg-muted uppercase">{children}</span>;
}

function Line({ label, value }: { label: string; value: string }) {
	return (
		<span className="flex h-6 items-center justify-between text-xs">
			<span className="text-fg-muted">{label}</span>
			<span className="tabular-nums">{value}</span>
		</span>
	);
}

function Meter({ value }: { value: number | null }) {
	return (
		<span className="h-0.5 bg-stroke-weak">
			{value !== null && (
				<span className="block h-full bg-fg-secondary" style={{ width: `${Math.min(1, Math.max(0, value)) * 100}%` }} />
			)}
		</span>
	);
}
