import { Tabs, TabsList, TabsTrigger } from "@hypeterminal/ui";
import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { cn } from "@/lib/cn";
import {
	MY_TIER,
	me,
	move,
	path,
	pnlClass,
	roundDates,
	signedUsd,
	type TierId,
	type Trader,
	tierIds,
	tiers,
	traderName,
	useTimeLeft,
} from "./data";
import { Identicon, RankMove, RoundSpark } from "./parts";
import { RoundStatus } from "./round-status";
import { RulesPopover } from "./rules-popover";
import { TopThree } from "./top-three";

export function TournamentBoardMobile() {
	const [tierId, setTierId] = useState<TierId>(MY_TIER);
	const tier = tiers[tierId];
	const t = useTimeLeft();

	return (
		<div className="flex flex-col">
			<div className="flex flex-col px-4 pt-6">
				<h1 className="text-lg font-semibold">Tournament</h1>
				<RoundStatus dates={roundDates(t.ms)} className="mt-2" />
			</div>

			<div className="mt-4 flex h-10 items-stretch justify-between border-b border-stroke-weak px-4">
				<Tabs value={tierId} onValueChange={(v) => setTierId(v as TierId)} variant="underline" className="h-full">
					<TabsList className="h-full border-b-0">
						{tierIds.map((id) => (
							<TabsTrigger key={id} value={id} className="h-full py-0">
								{tiers[id].label}
							</TabsTrigger>
						))}
					</TabsList>
				</Tabs>
				<div className="flex items-center">
					<RulesPopover tier={tier} />
				</div>
			</div>

			<div
				key={tierId}
				className="flex flex-col px-4 pt-4 duration-200 motion-safe:animate-in motion-safe:fade-in motion-safe:zoom-in-97"
			>
				<TopThree tier={tier} />
			</div>

			<div className="flex flex-col px-2 pt-8 pb-2">
				<div className="flex items-baseline gap-3 px-2">
					<h2 className="text-sm font-medium">Standings</h2>
					<span className="text-xs text-fg-muted tabular-nums">
						{tier.count.toLocaleString()} traders {tier.short}
					</span>
				</div>
				<div className="mt-2">
					{tier.traders.slice(0, 30).map((r) => (
						<MobileRow key={r.address} r={r} />
					))}
				</div>
			</div>

			<div className="sticky bottom-0 bg-background px-2 pt-2 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
				{tierId === MY_TIER ? (
					<div className="rounded-8 bg-control">
						<MobileRow r={me} you />
					</div>
				) : (
					<div className="rounded-8 bg-control p-3 text-xs text-fg-muted">
						You play at the {tiers[MY_TIER].label.toLowerCase()}.
					</div>
				)}
			</div>
		</div>
	);
}

interface RowProps {
	r: Trader;
	you?: boolean;
}

function MobileRow({ r, you }: RowProps) {
	return (
		<Link
			to="/tournament"
			search={{ trader: r.address }}
			resetScroll={false}
			className="flex h-12 items-center gap-3 rounded-6 px-2 text-xs tabular-nums transition-colors active:bg-band"
		>
			<span className="w-8 text-fg-muted">{r.rank}</span>
			<Identicon id={r.address} className="size-6 rounded-4" />
			<span className="flex min-w-0 flex-1 flex-col">
				<span className="flex items-center gap-2">
					<span className="truncate">{traderName(r)}</span>
					{you && <span className="rounded-full bg-fill px-2 text-2xs font-medium text-fg-inverse">You</span>}
				</span>
				<RankMove value={move(r)} className="text-2xs" />
			</span>
			<RoundSpark values={path(r)} width={48} height={18} />
			<span className={cn("w-[84px] text-right font-medium", pnlClass(r.pnl))}>{signedUsd(r.pnl, true)}</span>
		</Link>
	);
}
