import { useEffect, useRef } from "react";
import { layoutAroundMark } from "@/lib/chart/chart-lines";
import { getCandleStore } from "@/lib/chart/store";
import { cn } from "@/lib/cn";
import type { CrossHairMovedEventParams, IChartingLibraryWidget, IChartWidgetApi } from "@/types/charting_library";
import type { LineTag } from "./use-tradingview-lines";

const INSET = 8;
const GAP = 6;
const AXIS_TAG_HEIGHT = 20;
const AXIS_TAG_GAP = 1;

function toneText(tone: LineTag["tone"]) {
	if (tone === "up") return "text-market-up";
	if (tone === "down") return "text-market-down";
	return "text-warning";
}

function getLastPrice(chart: IChartWidgetApi): number | null {
	const ticker = chart.symbolExt()?.ticker ?? chart.symbol();
	return getCandleStore().getState().getLastBar(`${ticker}:${chart.resolution()}`)?.close ?? null;
}

interface Props {
	widget: IChartingLibraryWidget | null;
	tags: LineTag[];
}

export function ChartLineTags({ widget, tags }: Props) {
	const rootRef = useRef<HTMLDivElement>(null);

	useEffect(() => {
		const root = rootRef.current;
		if (!widget || !root || !tags.length) return;
		const chart = widget.activeChart();
		const chips = [...root.querySelectorAll<HTMLElement>("[data-index]")];
		const rules = [...root.querySelectorAll<HTMLElement>("[data-rule]")];
		const axisTags = [...root.querySelectorAll<HTMLElement>("[data-axis]")];
		const formatter = chart.priceFormatter();
		let frame = 0;
		let pointerPrice: number | null = null;
		const onCrosshair = ({ price }: CrossHairMovedEventParams) => {
			pointerPrice = Number.isFinite(price) ? price : null;
		};
		chart.crossHairMoved().subscribe(null, onCrosshair);

		function hide() {
			for (const el of [...chips, ...rules, ...axisTags]) el.style.visibility = "hidden";
		}

		function place() {
			frame = requestAnimationFrame(place);
			const iframe = root?.parentElement?.querySelector("iframe");
			const pane = iframe?.contentDocument?.querySelector(".chart-markup-table.pane");
			if (!root || !iframe || !pane) return hide();
			let range: { from: number; to: number } | null = null;
			let mode = 0;
			let inverted = false;
			try {
				const scale = chart.getPanes()[0]?.getMainSourcePriceScale();
				if (!scale) return hide();
				range = scale.getVisiblePriceRange();
				mode = scale.getMode();
				inverted = scale.isInverted();
			} catch {
				return hide();
			}
			if (!range || mode > 1 || (mode === 1 && range.from <= 0)) return hide();
			const map = mode === 1 ? Math.log : (v: number) => v;
			const hi = map(range.to);
			const lo = map(range.from);
			const box = root.getBoundingClientRect();
			const frameBox = iframe.getBoundingClientRect();
			const paneBox = pane.getBoundingClientRect();
			const top = frameBox.top - box.top + paneBox.top;
			const left = frameBox.left - box.left + paneBox.left;
			const toY = (price: number) => {
				const t = (hi - map(price)) / (hi - lo);
				return Math.round(top + (inverted ? 1 - t : t) * paneBox.height);
			};
			const placed: { chip: HTMLElement; y: number }[] = [];
			for (const chip of chips) {
				const tag = tags[Number(chip.dataset.index)];
				if (!tag || tag.price <= 0 || hi === lo) {
					chip.style.visibility = "hidden";
					continue;
				}
				const y = toY(tag.price);
				const inside = y >= top && y <= top + paneBox.height;
				chip.style.visibility = inside ? "visible" : "hidden";
				if (inside) placed.push({ chip, y });
			}
			for (const rule of rules) {
				const y = placed.find((p) => p.chip.dataset.index === rule.dataset.rule)?.y;
				rule.style.visibility = y == null ? "hidden" : "visible";
				if (y == null) continue;
				rule.style.width = `${paneBox.width}px`;
				rule.style.transform = `translate(${Math.round(left)}px, ${y}px)`;
			}
			const lastPrice = getLastPrice(chart);
			const lastY = lastPrice && lastPrice > 0 ? toY(lastPrice) - top : null;
			const pointerY = pointerPrice && pointerPrice > 0 ? toY(pointerPrice) - top : null;
			const items = placed.map(({ chip, y }) => ({ index: chip.dataset.index, y: y - top }));
			const labels = layoutAroundMark(items, lastY, AXIS_TAG_HEIGHT + AXIS_TAG_GAP, paneBox.height);
			for (const axisTag of axisTags) {
				const label = labels.find((l) => l.index === axisTag.dataset.axis);
				const tag = tags[Number(axisTag.dataset.axis)];
				const fits = label && label.ly >= AXIS_TAG_HEIGHT / 2 && label.ly <= paneBox.height - AXIS_TAG_HEIGHT / 2;
				const underPointer = label && pointerY != null && Math.abs(label.ly - pointerY) < AXIS_TAG_HEIGHT;
				axisTag.style.visibility = fits && !underPointer ? "visible" : "hidden";
				if (!label || !tag) continue;
				axisTag.textContent = formatter.format(tag.price);
				axisTag.style.transform = `translate(${Math.round(left + paneBox.width)}px, ${Math.round(top + label.ly)}px) translateY(-50%)`;
			}
			placed.sort((a, b) => a.y - b.y);
			let prev: { y: number; x: number; w: number } | null = null;
			for (const { chip, y } of placed) {
				const w = chip.offsetWidth;
				const x: number = prev && Math.abs(y - prev.y) < chip.offsetHeight + 2 ? prev.x + prev.w + GAP : left + INSET;
				chip.style.transform = `translate(${Math.round(x)}px, ${y}px) translateY(-50%)`;
				prev = { y, x, w };
			}
		}

		place();
		return () => {
			cancelAnimationFrame(frame);
			try {
				chart.crossHairMoved().unsubscribe(null, onCrosshair);
			} catch {
				/* Widget may already be disposed. */
			}
		};
	}, [widget, tags]);

	return (
		<div ref={rootRef} className="pointer-events-none absolute inset-0 overflow-hidden">
			{tags.map((tag, index) => (
				<span
					key={`rule-${tag.key}`}
					data-rule={index}
					className={cn(
						"absolute top-0 left-0 h-px bg-[repeating-linear-gradient(90deg,currentColor_0_4px,transparent_4px_8px)]",
						toneText(tag.tone),
					)}
					style={{ visibility: "hidden" }}
				/>
			))}
			{tags.map((tag, index) => (
				<span
					key={`axis-${tag.key}`}
					data-axis={index}
					className={cn(
						"absolute top-0 left-0 flex h-5 items-center rounded-4 bg-control-hover px-1.5 text-xs whitespace-nowrap tabular-nums",
						toneText(tag.tone),
					)}
					style={{ visibility: "hidden" }}
				/>
			))}
			{tags.map((tag, index) => (
				<span
					key={tag.key}
					data-index={index}
					className="absolute top-0 left-0 flex h-5 items-center gap-1.5 rounded-4 bg-fill pr-2 pl-1.5 text-2xs font-medium whitespace-nowrap text-fg-inverse tabular-nums"
					style={{ visibility: "hidden" }}
				>
					<span
						className={cn(
							"size-1.5 shrink-0 rounded-full",
							tag.tone === "up" && "bg-market-up",
							tag.tone === "down" && "bg-market-down",
							tag.tone === "warning" && "bg-warning",
						)}
					/>
					{tag.body}
					{tag.qty && <span className="text-fg-inverse-muted">{tag.qty}</span>}
				</span>
			))}
		</div>
	);
}
