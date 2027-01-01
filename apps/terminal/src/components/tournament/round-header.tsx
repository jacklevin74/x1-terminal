import { useCallback } from "react";
import { roundDates, type Tier, usd, useTimeLeft } from "@/components/tournament/data";
import { Countdown } from "@/components/tournament/winner-parts";
import { Dots, hash, type Px } from "@/components/ui/dots";
import { RoundStatus } from "./round-status";

const ROUND_MS = 7 * 24 * 3600 * 1000;
const PITCH = 6;

// The round: one strip for the seven days. Past time is filled, time left is faint.
interface Props {
	tier: Tier;
}

export function RoundHeader({ tier }: Props) {
	const { ms } = useTimeLeft();
	const minute = Math.ceil(ms / 60_000);
	const done = 1 - (minute * 60_000) / ROUND_MS;
	const dates = roundDates(ms);
	const build = useCallback(
		(width: number, height: number) => {
			const cols = Math.floor(width / PITCH);
			const rows = Math.floor(height / PITCH);
			const head = Math.floor(cols * done);
			const out: Px[] = [];
			for (let c = 0; c < cols; c++) {
				for (let r = 0; r < rows; r++) {
					const past = c < head;
					const near = Math.max(0, 1 - (head - c) / (cols * 0.45));
					const alpha = past ? 0.16 + near * 0.6 * (0.5 + hash(c, r) * 0.5) : 0.13;
					out.push({
						x: c * PITCH,
						y: r * PITCH,
						size: 4,
						alpha: c === head ? 1 : alpha,
						ink: c === head ? "fg" : "dot",
					});
				}
			}
			return out;
		},
		[done],
	);
	return (
		<header className="border-b border-stroke-weak">
			<div className="flex flex-col gap-6 py-7 mx-auto w-full max-w-[1440px] px-8 max-md:px-4">
				<div className="flex items-end justify-between gap-5 max-md:flex-col max-md:items-start">
					<div className="flex flex-col gap-2">
						<h1 className="text-lg font-semibold">Tournament</h1>
						<RoundStatus />
					</div>
					<div className="flex flex-col gap-2 md:items-end">
						<span className="text-xs text-fg-muted">Example prize pool</span>
						<span className="text-2xl leading-none font-semibold tracking-tight tabular-nums">{usd(tier.pot)}</span>
					</div>
				</div>
				<div className="flex flex-col gap-3">
					<Dots build={build} className="h-9 w-full" />
					<div className="flex items-baseline justify-between text-xs text-fg-muted tabular-nums">
						<span>{dates.start}</span>
						<span className="flex items-baseline gap-2">
							<Countdown dark={false} className="text-sm text-fg" />
							left
						</span>
						<span>{dates.end}</span>
					</div>
				</div>
			</div>
		</header>
	);
}
