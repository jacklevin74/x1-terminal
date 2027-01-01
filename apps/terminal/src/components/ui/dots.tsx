import { useEffect, useRef } from "react";
import { cn } from "@/lib/cn";

export type Ink = "dot" | "fg" | "accent";

export interface Px {
	x: number;
	y: number;
	size: number;
	alpha: number;
	ink: Ink;
}

interface DotsProps {
	build: (width: number, height: number) => Px[];
	drift?: boolean;
	className?: string;
}

const FRAME_MS = 80;
const DRIFT_MS = 14_000;

/** Draws square dots on whole pixels. `build` must be stable (module scope or useCallback). */
export function Dots({ build, drift = false, className }: DotsProps) {
	const ref = useRef<HTMLCanvasElement>(null);
	useEffect(() => {
		const canvas = ref.current;
		const ctx = canvas?.getContext("2d");
		if (!canvas || !ctx) return;
		const still = window.matchMedia("(prefers-reduced-motion: reduce)");
		let list: Px[] = [];
		let inks: Record<Ink, string> = { dot: "", fg: "", accent: "" };

		function draw(now: number) {
			if (!canvas || !ctx) return;
			const scale = window.devicePixelRatio || 1;
			ctx.setTransform(scale, 0, 0, scale, 0, 0);
			ctx.clearRect(0, 0, canvas.width, canvas.height);
			const phase = (now / DRIFT_MS) * Math.PI * 2;
			const wave = drift && !still.matches;
			for (const p of list) {
				const k = wave && p.ink === "dot" ? 0.95 + 0.45 * Math.sin((p.x + p.y * 0.8) / 70 - phase) : 1;
				ctx.globalAlpha = Math.min(1, p.alpha * k);
				ctx.fillStyle = inks[p.ink];
				ctx.fillRect(p.x, p.y, p.size, p.size);
			}
		}

		function rebuild() {
			if (!canvas) return;
			const scale = window.devicePixelRatio || 1;
			canvas.width = Math.round(canvas.clientWidth * scale);
			canvas.height = Math.round(canvas.clientHeight * scale);
			const style = getComputedStyle(canvas);
			inks = {
				dot: style.getPropertyValue("--dot").trim(),
				fg: style.color,
				accent: style.getPropertyValue("--dot-accent").trim(),
			};
			list = build(canvas.clientWidth, canvas.clientHeight);
			draw(performance.now());
		}

		rebuild();
		const resize = new ResizeObserver(rebuild);
		resize.observe(canvas);
		const theme = new MutationObserver(rebuild);
		theme.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
		const timer =
			drift && !still.matches
				? window.setInterval(() => {
						if (!document.hidden) draw(performance.now());
					}, FRAME_MS)
				: undefined;
		return () => {
			resize.disconnect();
			theme.disconnect();
			window.clearInterval(timer);
		};
	}, [build, drift]);
	return (
		<div aria-hidden="true" className={cn("pointer-events-none text-fg", className)}>
			<canvas ref={ref} className="block size-full" />
		</div>
	);
}

export function hash(x: number, y: number) {
	const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
	return s - Math.floor(s);
}
