import { buildField, type Dot, getWave } from "@/lib/ui/dot-field";

const FADE_IN_DELAY_MS = 180;
const FADE_IN_MS = 500;
const GROUND_IN_MS = 200;
const WAIT_FRAME_MS = 80;
const FADE_OUT_MS = 180;
const REMOUNT_GAP_MS = 400;

interface Leaving {
	level: number;
	ground: number;
	startedAt: number;
	onDone: () => void;
}

function clamp01(value: number): number {
	return Math.min(1, Math.max(0, value));
}

export function getCoverLevel(elapsedMs: number): number {
	return 1 - (1 - clamp01((elapsedMs - FADE_IN_DELAY_MS) / FADE_IN_MS)) ** 3;
}

export function getFadeOut(elapsedMs: number): number {
	return 1 - clamp01(elapsedMs / FADE_OUT_MS);
}

let lastCover: { startedAt: number; endedAt: number } | null = null;

export function createChartCover(canvas: HTMLCanvasElement, onLevel: (level: number) => void) {
	const ctx = canvas.getContext("2d");
	const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
	let dots: Dot[] = [];
	let colors = readColors();
	let timer: number | undefined;
	let frame: number | undefined;
	let startedAt = getStart();
	let leaving: Leaving | null = null;
	let isOverChart = false;

	function getStart() {
		const now = performance.now();
		return lastCover && now - lastCover.endedAt < REMOUNT_GAP_MS ? lastCover.startedAt : now;
	}

	function readColors() {
		const style = getComputedStyle(canvas);
		const read = (name: string) => style.getPropertyValue(name).trim();
		return { ground: read("--bg-canvas"), dot: read("--dot"), accent: read("--dot-accent") };
	}

	function getGround(now: number) {
		return isOverChart ? clamp01((now - startedAt - FADE_IN_DELAY_MS) / GROUND_IN_MS) : 1;
	}

	function paint(now: number, level: number, ground: number) {
		if (!ctx) return;
		const { clientWidth: width, clientHeight: height } = canvas;
		const scale = window.devicePixelRatio || 1;
		ctx.setTransform(scale, 0, 0, scale, 0, 0);
		ctx.clearRect(0, 0, width, height);
		ctx.globalAlpha = ground;
		ctx.fillStyle = colors.ground;
		ctx.fillRect(0, 0, width, height);
		for (const dot of dots) {
			ctx.globalAlpha = dot.alpha * level * (reduceMotion ? 1 : getWave(dot.x, now));
			ctx.fillStyle = dot.accent ? colors.accent : colors.dot;
			ctx.fillRect(dot.x, dot.y, dot.w, dot.h);
		}
		onLevel(level);
	}

	function wait() {
		const now = performance.now();
		const level = getCoverLevel(now - startedAt);
		const ground = getGround(now);
		paint(now, level, ground);
		const isStill = reduceMotion && level === 1 && ground === 1;
		timer = isStill ? undefined : window.setTimeout(wait, WAIT_FRAME_MS);
	}

	function fadeOut() {
		if (!leaving) return;
		const now = performance.now();
		const left = getFadeOut(now - leaving.startedAt);
		paint(now, leaving.level * left, leaving.ground * left);
		if (left > 0) {
			frame = requestAnimationFrame(fadeOut);
			return;
		}
		const { onDone } = leaving;
		leaving = null;
		lastCover = null;
		onDone();
	}

	function stop() {
		window.clearTimeout(timer);
		if (frame !== undefined) cancelAnimationFrame(frame);
	}

	function resize() {
		const scale = window.devicePixelRatio || 1;
		canvas.width = Math.round(canvas.clientWidth * scale);
		canvas.height = Math.round(canvas.clientHeight * scale);
		colors = readColors();
		dots = buildField(canvas.clientWidth, canvas.clientHeight, true);
		if (leaving) return;
		stop();
		wait();
	}

	const observer = new ResizeObserver(resize);
	observer.observe(canvas);

	return {
		show(overChart: boolean) {
			isOverChart = overChart;
			if (leaving) startedAt = performance.now();
			leaving = null;
			stop();
			wait();
		},
		leave(onDone: () => void) {
			stop();
			if (reduceMotion || document.hidden) {
				onDone();
				return;
			}
			const now = performance.now();
			leaving = { level: getCoverLevel(now - startedAt), ground: getGround(now), startedAt: now, onDone };
			fadeOut();
		},
		dispose() {
			if (!leaving) lastCover = { startedAt, endedAt: performance.now() };
			stop();
			observer.disconnect();
		},
	};
}
