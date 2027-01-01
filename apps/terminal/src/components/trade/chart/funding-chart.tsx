import { useLingui } from "@lingui/react/macro";
import { useEffect, useId, useState } from "react";
import { type FundingPoint, getFundingSeries } from "@/domain/market";
import { useFundingHistory } from "@/hooks/trade/use-funding-history";
import { cn } from "@/lib/cn";
import { formatDateTimeShort, formatPercent } from "@/lib/format";
import { niceTicks } from "@/lib/portfolio/format";
import { getValueColorClass } from "@/lib/ui/value-color";
import { ChartCover } from "./chart-cover";
import { ChartStatus } from "./chart-status";

const INTERVALS = [
	{ label: "1h", hours: 1 },
	{ label: "8h", hours: 8 },
	{ label: "D", hours: 24 },
] as const;

const AXIS_WIDTH = 64;
const PAD_Y = 12;
const X_LABEL_COUNT = 6;
const TICK_PRECISION = 10_000;

interface Props {
	coin: string;
}

interface Scale {
	ticks: number[];
	y: (value: number) => number;
}

function getScale(values: number[], height: number): Scale {
	const min = Math.min(0, ...values);
	const max = Math.max(0, ...values);
	const span = max - min || 0.0001;
	return {
		ticks: niceTicks(min * TICK_PRECISION, (min + span) * TICK_PRECISION, 4).ticks.map((tick) => tick / TICK_PRECISION),
		y: (value) => PAD_Y + (1 - (value - min) / span) * (height - PAD_Y * 2),
	};
}

function toPath(points: [number, number][]) {
	return points.map(([x, y], index) => `${index ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`).join("");
}

export function FundingChart({ coin }: Props) {
	const { t } = useLingui();
	const clipId = useId();
	const [hours, setHours] = useState<number>(8);
	const [element, setElement] = useState<HTMLDivElement | null>(null);
	const [size, setSize] = useState({ width: 0, height: 0 });
	const [hoverIndex, setHoverIndex] = useState<number | null>(null);
	const { data, isError } = useFundingHistory(coin);
	const isLoading = !data && !isError;
	const series = getFundingSeries(data ?? [], hours);

	useEffect(() => {
		if (!element) return;
		const observer = new ResizeObserver(([entry]) =>
			setSize({ width: Math.floor(entry.contentRect.width), height: Math.floor(entry.contentRect.height) }),
		);
		observer.observe(element);
		return () => observer.disconnect();
	}, [element]);

	const { width, height } = size;
	const rate = getScale(
		series.map((point) => point.rate),
		height,
	);
	const cumulative = getScale(
		series.map((point) => point.cumulative),
		height,
	);
	const first = series[0]?.time ?? 0;
	const last = series.at(-1)?.time ?? 0;
	const x = (time: number) => ((time - first) / (last - first || 1)) * width;
	const ratePath = toPath(series.map((point) => [x(point.time), rate.y(point.rate)]));
	const cumulativePath = toPath(series.map((point) => [x(point.time), cumulative.y(point.cumulative)]));
	const zero = rate.y(0);
	const shown: FundingPoint | undefined = series[hoverIndex ?? series.length - 1];
	const hovered = hoverIndex === null ? undefined : series[hoverIndex];
	const xLabels = Array.from({ length: X_LABEL_COUNT }, (_, i) => first + ((last - first) * i) / (X_LABEL_COUNT - 1));

	function handleMove(event: React.MouseEvent<HTMLDivElement>) {
		const offset = event.clientX - event.currentTarget.getBoundingClientRect().left;
		const time = first + (offset / (width || 1)) * (last - first);
		const index = Math.round((time - first) / (hours * 3_600_000));
		setHoverIndex(Math.max(0, Math.min(series.length - 1, index)));
	}

	function handleInterval(next: number) {
		setHours(next);
		setHoverIndex(null);
	}

	return (
		<div className="relative flex h-full min-h-0 flex-col px-3 pb-2">
			<div className="flex h-9 shrink-0 items-center gap-4 text-xs">
				<span className="flex items-center gap-1.5 whitespace-nowrap">
					<span className="text-fg-muted">{t`Funding rate`}</span>
					<span className={cn("tabular-nums", getValueColorClass(shown?.rate))}>{formatRate(shown?.rate)}</span>
				</span>
				<span className="flex items-center gap-1.5 whitespace-nowrap">
					<span className="text-fg-muted">{t`30-day total`}</span>
					<span className="tabular-nums text-fg">{formatRate(shown?.cumulative)}</span>
				</span>
				{hovered && (
					<span className="truncate tabular-nums text-fg-muted">{formatDateTimeShort(new Date(hovered.time))}</span>
				)}
				<div className="ml-auto flex items-center gap-3">
					{INTERVALS.map((interval) => (
						<button
							key={interval.label}
							type="button"
							aria-pressed={interval.hours === hours}
							onClick={() => handleInterval(interval.hours)}
							className={cn(
								"transition-colors hover:text-fg",
								interval.hours === hours ? "font-medium text-fg" : "text-fg-muted",
							)}
						>
							{interval.label}
						</button>
					))}
				</div>
			</div>
			<div className="flex min-h-0 flex-1">
				<AxisLabels scale={rate} align="left" />
				<div
					ref={setElement}
					role="img"
					aria-label={t`Funding rate chart`}
					className="relative min-w-0 flex-1"
					onMouseMove={handleMove}
					onMouseLeave={() => setHoverIndex(null)}
				>
					{width > 0 && height > 0 && series.length > 1 && (
						<svg width={width} height={height} className="absolute inset-0" aria-hidden="true">
							<clipPath id={`${clipId}-up`}>
								<rect width={width} height={zero} />
							</clipPath>
							<clipPath id={`${clipId}-down`}>
								<rect y={zero} width={width} height={Math.max(0, height - zero)} />
							</clipPath>
							<line x2={width} y1={zero} y2={zero} stroke="var(--color-fg-disabled)" strokeDasharray="3 3" />
							<path d={cumulativePath} fill="none" stroke="var(--color-fg-secondary)" strokeWidth={1.5} />
							<path
								d={ratePath}
								fill="none"
								stroke="var(--color-market-up)"
								strokeWidth={1.5}
								clipPath={`url(#${clipId}-up)`}
							/>
							<path
								d={ratePath}
								fill="none"
								stroke="var(--color-market-down)"
								strokeWidth={1.5}
								clipPath={`url(#${clipId}-down)`}
							/>
							{hovered && (
								<line x1={x(hovered.time)} x2={x(hovered.time)} y2={height} stroke="var(--color-fg-disabled)" />
							)}
						</svg>
					)}
				</div>
				<AxisLabels scale={cumulative} align="right" />
			</div>
			<div
				className="flex h-5 shrink-0 items-center justify-between text-2xs tabular-nums text-fg-muted"
				style={{ paddingInline: AXIS_WIDTH }}
			>
				{last > first && xLabels.map((time) => <span key={time}>{formatDay(time)}</span>)}
			</div>
			<ChartCover loading={isLoading} plotClassName="top-9" />
			{!isLoading && series.length < 2 && <ChartStatus label={getStatusLabel()} className="top-9" />}
		</div>
	);

	function getStatusLabel() {
		if (isError) return t`Could not load funding history`;
		return t`No funding history for this market`;
	}
}

function AxisLabels({ scale, align }: { scale: Scale; align: "left" | "right" }) {
	return (
		<div className="relative shrink-0" style={{ width: AXIS_WIDTH }}>
			{scale.ticks.map((tick) => (
				<span
					key={tick}
					className={cn(
						"absolute -translate-y-1/2 text-2xs tabular-nums text-fg-muted",
						align === "left" ? "left-0" : "right-0",
					)}
					style={{ top: scale.y(tick) }}
				>
					{formatPercent(tick, { maximumFractionDigits: 4 })}
				</span>
			))}
		</div>
	);
}

function formatRate(value: number | undefined) {
	return formatPercent(value, { minimumFractionDigits: 4, signDisplay: "exceptZero" });
}

function formatDay(time: number) {
	return new Date(time).toLocaleDateString(undefined, { month: "short", day: "numeric" });
}
