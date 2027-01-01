import { Link, useSearch } from "@tanstack/react-router";
import type { Tier } from "@/components/tournament/data";
import { traderName } from "@/components/tournament/data";
import { Identicon } from "@/components/tournament/parts";
import { cn } from "@/lib/cn";
import { AssetStack, Countdown, Laurel, PnlArea, Prize, signedUsd, usd, usdCompact } from "./winner-parts";

interface Props {
	tier: Tier;
	className?: string;
}

export function TopThree({ tier, className }: Props) {
	const { trader } = useSearch({ from: "/tournament" });
	return (
		<section
			className={cn(
				"grid grid-cols-[236px_repeat(3,minmax(0,1fr))] gap-0.5 overflow-hidden rounded-4 text-fg max-md:grid-cols-1",
				className,
			)}
		>
			<div className="flex flex-col justify-between gap-4 bg-overlay p-4">
				<div className="flex flex-col gap-1">
					<span className="text-xs text-fg-muted">Example prize pool</span>
					<span className="flex items-baseline gap-1.5 text-2xl leading-none font-semibold tracking-tight tabular-nums">
						{usd(tier.pot)}
					</span>
				</div>
				<Countdown dark={false} className="text-base" />
			</div>
			{tier.traders.slice(0, 3).map((t) => (
				<article
					key={t.address}
					className={cn(
						"relative flex flex-col gap-3 bg-overlay p-4 transition-colors hover:bg-control",
						trader === t.address && "bg-control",
					)}
				>
					<Link
						to="/tournament"
						search={{ trader: t.address }}
						resetScroll={false}
						aria-label={traderName(t)}
						className="absolute inset-0"
					/>
					<header className="flex items-center gap-3">
						<Identicon id={t.address} className="size-10 rounded-4" />
						<div className="flex min-w-0 flex-1 flex-col gap-1">
							<span className="truncate text-sm font-medium">{traderName(t)}</span>
							<span className="relative z-10 flex w-fit">
								<AssetStack t={t} size="size-4" ring="ring-overlay" />
							</span>
						</div>
						<Laurel rank={t.rank} size={40} />
					</header>
					<div className="flex items-end gap-3">
						<div className="flex flex-col gap-0.5">
							<span className="text-base font-semibold text-market-up tabular-nums">{signedUsd(t.pnl)}</span>
							<span className="text-xs whitespace-nowrap text-fg-muted tabular-nums">{usdCompact(t.vlm)} volume</span>
						</div>
						<PnlArea t={t} height={40} grid={false} className="min-w-0 flex-1" />
					</div>
					<div className="flex items-center justify-between text-xs text-fg-muted">
						<span>Prize</span>
						<Prize tier={tier} rank={t.rank} className="text-sm text-fg" />
					</div>
				</article>
			))}
		</section>
	);
}
