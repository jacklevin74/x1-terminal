import { t } from "@lingui/core/macro";
import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/cn";
import { createChartCover } from "@/lib/ui/chart-cover";

interface Props {
	loading: boolean;
	framed?: boolean;
	overChart?: boolean;
	plotClassName?: string;
}

export function ChartCover({ loading, framed = true, overChart = false, plotClassName }: Props) {
	const [present, setPresent] = useState(loading);
	if (loading && !present) setPresent(true);
	const canvasRef = useRef<HTMLCanvasElement>(null);
	const labelRef = useRef<HTMLSpanElement>(null);
	const coverRef = useRef<ReturnType<typeof createChartCover> | null>(null);
	const overChartRef = useRef(overChart);

	useEffect(() => {
		overChartRef.current = overChart;
	}, [overChart]);

	useEffect(() => {
		if (!present || !canvasRef.current) return;
		const cover = createChartCover(canvasRef.current, (level) => {
			if (labelRef.current) labelRef.current.style.opacity = String(level);
		});
		coverRef.current = cover;
		return () => {
			coverRef.current = null;
			cover.dispose();
		};
	}, [present]);

	useEffect(() => {
		const cover = coverRef.current;
		if (!present || !cover) return;
		if (loading) {
			cover.show(overChartRef.current);
			return;
		}
		cover.leave(() => setPresent(false));
	}, [loading, present]);

	if (!present) return null;
	return (
		<div className={cn("pointer-events-none absolute inset-0 z-10", !framed && "bg-canvas")}>
			<div className={cn("absolute inset-0", plotClassName)}>
				<div className="absolute inset-0" aria-hidden="true">
					<canvas ref={canvasRef} className="block size-full" />
				</div>
				<output className="absolute inset-0 flex items-center justify-center text-xs text-fg-muted">
					<span ref={labelRef} className="opacity-0">
						{loading && t`Loading`}
					</span>
				</output>
			</div>
		</div>
	);
}
