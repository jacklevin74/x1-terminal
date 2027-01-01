import { moodColor } from "@/lib/mood/signal";

function grain(x: number, y: number) {
	const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
	return s - Math.floor(s);
}

interface MoodDotsProps {
	score: number;
	columns: number;
	rows: number;
	pitch: number;
	dot: number;
}

/** The X1 dots, lit from the centre column out to the score. */
export function MoodDots({ score, columns, rows, pitch, dot }: MoodDotsProps) {
	const mid = (columns - 1) / 2;
	const reach = (Math.min(100, Math.abs(score)) / 100) * mid;
	const cells = Array.from({ length: columns * rows }, (_, i) => ({ c: i % columns, r: Math.floor(i / columns) }));
	return (
		<svg
			width={columns * pitch - (pitch - dot)}
			height={rows * pitch - (pitch - dot)}
			className="block shrink-0"
			aria-hidden="true"
		>
			{cells.map(({ c, r }) => {
				const distance = Math.abs(c - mid);
				const lit = reach > 0 && distance <= reach && (c === mid || c > mid === score > 0);
				const alpha = lit
					? 0.35 + 0.65 * (distance / reach) ** 2 * (0.6 + 0.4 * grain(c, r))
					: 0.08 + 0.14 * grain(c, r);
				return (
					<rect
						key={`${c}-${r}`}
						x={c * pitch}
						y={r * pitch}
						width={dot}
						height={dot}
						fill={lit ? moodColor(score) : "var(--dot)"}
						opacity={alpha}
					/>
				);
			})}
		</svg>
	);
}

export function MoodMark({ score, size }: { score: number; size: number }) {
	const dot = size / 12;
	return <MoodDots score={score} columns={11} rows={5} pitch={dot * 1.75} dot={dot} />;
}

/** A one pixel track with a two pixel fill from zero and a white tip at the score. */
export function ThinBar({ score, band = 0 }: { score: number; band?: number }) {
	const half = Math.min(100, Math.abs(score)) / 2;
	const up = score >= 0;
	return (
		<span className="relative block h-3">
			<span className="absolute inset-x-0 top-1/2 h-px -translate-y-1/2 bg-fg-disabled" />
			{band > 0 && (
				<span
					className="absolute top-1/2 h-px -translate-y-1/2 bg-fg-muted"
					style={{ left: `${50 - band / 2}%`, width: `${band}%` }}
				/>
			)}
			<span
				className="absolute top-1/2 h-0.5 -translate-y-1/2 transition-[width,left] duration-500"
				style={{ background: moodColor(score), width: `${half}%`, left: up ? "50%" : `${50 - half}%` }}
			/>
			<span className="absolute top-1/2 left-1/2 h-2 w-px -translate-1/2 bg-fg-muted" />
			{score !== 0 && (
				<span
					className="absolute top-1/2 h-3 w-0.5 -translate-1/2 bg-fg transition-[left] duration-500"
					style={{ left: `${up ? 50 + half : 50 - half}%` }}
				/>
			)}
		</span>
	);
}
