import { useEffect, useRef } from "react";
import { cn } from "@/lib/cn";
import { buildDots, type Dot, type DotLight, type DotShape, getLightAlpha, getWave } from "@/lib/ui/dot-field";

const FRAME_MS = 80;
const MIN_WIDTH_PX = 60;
const LIT_ALPHA = 0.6;
const DRIFT_PERIOD_MS = 14_000;

interface Props {
	shape?: DotShape;
	lights?: DotLight[];
	onDots?: (dots: Dot[]) => void;
	waiting?: boolean;
	drift?: boolean;
	className?: string;
}

function readColors(canvas: HTMLCanvasElement) {
	const style = getComputedStyle(canvas);
	const read = (name: string) => style.getPropertyValue(name).trim();
	return {
		dot: read("--dot"),
		accent: read("--dot-accent"),
		buy: read("--market-up"),
		sell: read("--market-down"),
	};
}

export function DotField({ shape = "field", lights, onDots, waiting = false, drift = false, className }: Props) {
	const canvasRef = useRef<HTMLCanvasElement>(null);
	const startRef = useRef<() => void>(() => {});
	const lightsRef = useRef<DotLight[]>([]);
	const onDotsRef = useRef(onDots);

	useEffect(() => {
		onDotsRef.current = onDots;
	}, [onDots]);

	useEffect(() => {
		lightsRef.current = lights ?? [];
		startRef.current();
	}, [lights]);

	useEffect(() => {
		const canvas = canvasRef.current;
		const ctx = canvas?.getContext("2d");
		if (!canvas || !ctx || typeof ResizeObserver === "undefined") return;
		const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
		const still = document.createElement("canvas");
		const stillCtx = still.getContext("2d");
		if (!stillCtx) return;
		let dots: Dot[] = [];
		let colors = readColors(canvas);
		let timer: number | undefined;

		function paintDots(target: CanvasRenderingContext2D, getAlpha: (dot: Dot) => number) {
			for (const dot of dots) {
				target.globalAlpha = getAlpha(dot);
				target.fillStyle = dot.accent ? colors.accent : colors.dot;
				target.fillRect(dot.x, dot.y, dot.w, dot.h);
			}
		}

		function draw(now: number) {
			if (!canvas || !ctx) return;
			const scale = window.devicePixelRatio || 1;
			ctx.setTransform(1, 0, 0, 1, 0, 0);
			ctx.globalAlpha = 1;
			ctx.clearRect(0, 0, canvas.width, canvas.height);
			const wave = (waiting || drift) && !reduceMotion.matches;
			if (!wave && still.width > 0 && still.height > 0) ctx.drawImage(still, 0, 0);
			ctx.setTransform(scale, 0, 0, scale, 0, 0);
			if (wave && waiting) paintDots(ctx, (dot) => dot.alpha * getWave(dot.x, now));
			else if (wave) {
				const phase = (now / DRIFT_PERIOD_MS) * Math.PI * 2;
				paintDots(ctx, (dot) => dot.alpha * (0.95 + 0.45 * Math.sin((dot.x + dot.y * 0.8) / 70 - phase)));
			}
			for (const light of lightsRef.current) {
				const alpha = getLightAlpha(now - light.start) * LIT_ALPHA;
				if (alpha <= 0) continue;
				ctx.globalAlpha = alpha;
				ctx.fillStyle = colors[light.side];
				for (const dot of light.dots) ctx.fillRect(dot.x, dot.y, dot.w, dot.h);
			}
		}

		function isActive(now: number) {
			if (reduceMotion.matches || document.hidden) return false;
			return waiting || drift || lightsRef.current.some((light) => getLightAlpha(now - light.start) > 0);
		}

		function tick(now: number) {
			draw(now);
			timer = isActive(now) ? window.setTimeout(() => tick(performance.now()), FRAME_MS) : undefined;
		}

		function start() {
			if (timer === undefined && !reduceMotion.matches) tick(performance.now());
		}

		function rebuild() {
			if (!canvas) return;
			const { clientWidth: width, clientHeight: height } = canvas;
			const scale = window.devicePixelRatio || 1;
			canvas.width = Math.round(width * scale);
			canvas.height = Math.round(height * scale);
			colors = readColors(canvas);
			dots = width < MIN_WIDTH_PX ? [] : buildDots(shape, width, height);
			if (stillCtx) {
				still.width = canvas.width;
				still.height = canvas.height;
				stillCtx.setTransform(scale, 0, 0, scale, 0, 0);
				paintDots(stillCtx, (dot) => dot.alpha);
			}
			onDotsRef.current?.(dots);
			draw(performance.now());
			start();
		}

		startRef.current = start;
		const resize = new ResizeObserver(rebuild);
		resize.observe(canvas);
		const theme = new MutationObserver(rebuild);
		theme.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
		document.addEventListener("visibilitychange", start);
		return () => {
			startRef.current = () => {};
			resize.disconnect();
			theme.disconnect();
			document.removeEventListener("visibilitychange", start);
			window.clearTimeout(timer);
		};
	}, [shape, waiting, drift]);

	return (
		<div className={cn("pointer-events-none", className)} aria-hidden="true">
			<canvas ref={canvasRef} className="block size-full" />
		</div>
	);
}
