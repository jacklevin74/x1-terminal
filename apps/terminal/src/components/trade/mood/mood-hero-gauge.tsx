import { moodColor, moodLabel, signedScore } from "@/lib/mood/signal";
import { MoodDots } from "./mood-parts";
import { useRevealValue } from "./use-reveal-value";

interface Props {
	score: number;
	name: string;
}

export function MoodHeroGauge({ score: target, name }: Props) {
	const { value: score, settled } = useRevealValue(target);
	return (
		<div>
			<div className="flex items-end justify-between">
				<div className="flex flex-col gap-2">
					<span className="text-xs text-fg-muted">{name} mood</span>
					<span className="text-[40px] leading-none font-medium tabular-nums" style={{ color: moodColor(score) }}>
						{signedScore(Math.round(score))}
					</span>
				</div>
				<span className="text-sm transition-opacity duration-300" style={{ opacity: settled ? 1 : 0 }}>
					{moodLabel(target)}
				</span>
			</div>
			<div className="mt-5">
				<MoodDots score={score} columns={65} rows={9} pitch={6} dot={3} />
			</div>
			<div className="mt-2 flex justify-between text-2xs text-fg-muted">
				<span>−100</span>
				<span>0</span>
				<span>+100</span>
			</div>
		</div>
	);
}
