export type DotShape = "field" | "globe" | "edges";

export interface Dot {
	x: number;
	y: number;
	w: number;
	h: number;
	alpha: number;
	accent: boolean;
}

export interface DotLight {
	dots: Dot[];
	side: "buy" | "sell";
	start: number;
}

export const DOT_PITCH = 6;
const DOT_SIZE = 4;
export const LIGHT_MS = 2200;
const MAX_LIT_DOTS = 7;

function hash(x: number, y: number): number {
	const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
	return s - Math.floor(s);
}

function noise(x: number, y: number): number {
	const i = Math.floor(x);
	const j = Math.floor(y);
	const f = x - i;
	const g = y - j;
	const u = f * f * (3 - 2 * f);
	const v = g * g * (3 - 2 * g);
	const top = hash(i, j) * (1 - u) + hash(i + 1, j) * u;
	const bottom = hash(i, j + 1) * (1 - u) + hash(i + 1, j + 1) * u;
	return top * (1 - v) + bottom * v;
}

function getReach(x: number, y: number, width: number, height: number, edges: boolean): number {
	if (!edges) return Math.max(0, 1 - (width - x) / Math.min(width, 300)) ** 1.5;
	const side = Math.max(0, 1 - Math.min(x, width - x) / Math.min(width / 2, 300)) ** 1.4;
	return side * Math.min(1, y / height + 0.05) ** 1.6;
}

export function buildField(width: number, height: number, edges = false): Dot[] {
	const dots: Dot[] = [];
	const offset = (height % DOT_PITCH) / 2;
	const strength = edges ? 0.3 : 0.25;
	for (let row = 0; row * DOT_PITCH < height; row++) {
		for (let col = 0; col * DOT_PITCH < width; col++) {
			const reach = getReach(col * DOT_PITCH, row * DOT_PITCH, width, height, edges);
			const grain = noise(col * 0.22, row * 0.22) * 0.6 + hash(col, row) * 0.5;
			const alpha = Math.max(0, reach * 1.15 - 0.3 * (1 - grain)) * grain * strength;
			if (alpha < 0.03) continue;
			dots.push({
				x: col * DOT_PITCH + 1,
				y: row * DOT_PITCH + offset,
				w: DOT_SIZE,
				h: DOT_SIZE,
				alpha,
				accent: edges && hash(col + 9, row + 4) > 0.86,
			});
		}
	}
	return dots;
}

export function buildGlobe(width: number, height: number): Dot[] {
	const dots: Dot[] = [];
	const radius = 300;
	const cx = width - 130;
	const cy = radius + 8;
	for (let ring = 0; ring < 11; ring++) {
		const r = radius - 2.6 * ring ** 1.25;
		const step = 5.4 / r;
		const half = Math.ceil(0.72 / step);
		for (let k = -half; k <= half; k++) {
			const angle = (k + (ring % 2) * 0.5) * step;
			const x = cx + Math.sin(angle) * r;
			const y = cy - Math.cos(angle) * r;
			if (x < 0 || x > width || y > height) continue;
			const land = noise(angle * 11 + 4, ring * 0.3) > 0.36;
			const shade = ring === 0 ? 0.34 : 0.09 + (land ? 0.24 * hash(k, ring) + 0.06 : 0);
			const fade = Math.min(1, (height - y) / 14) * Math.min(1, x / 40);
			const alpha = shade * fade;
			if (alpha < 0.03) continue;
			dots.push({ x, y, w: 2.4, h: 1.2 + ring * 0.07, alpha, accent: land && hash(k + 3, ring) > 0.9 });
		}
	}
	return dots;
}

export function buildDots(shape: DotShape, width: number, height: number): Dot[] {
	if (shape === "globe") return buildGlobe(width, height);
	return buildField(width, height, shape === "edges");
}

export function getWave(x: number, now: number): number {
	return 0.65 + 0.35 * Math.sin(x / 48 - now / 600);
}

export function getLitDotCount(notional: number): number {
	if (!(notional > 0)) return 0;
	return Math.min(MAX_LIT_DOTS, Math.max(1, Math.floor(Math.log10(notional)) - 1));
}

export function pickLitDots(dots: Dot[], count: number, seed: number): Dot[] {
	if (dots.length === 0 || count <= 0) return [];
	const bright = dots.filter((dot) => dot.alpha > 0.07);
	const pool = bright.length > 0 ? bright : dots;
	const anchor = pool[Math.floor(hash(seed, 1.7) * pool.length)];
	const reach = DOT_PITCH * 4;
	return dots
		.filter((dot) => Math.abs(dot.x - anchor.x) <= reach && Math.abs(dot.y - anchor.y) <= reach)
		.sort((a, b) => Math.hypot(a.x - anchor.x, a.y - anchor.y) - Math.hypot(b.x - anchor.x, b.y - anchor.y))
		.slice(0, count);
}

export function getLightAlpha(elapsedMs: number): number {
	if (elapsedMs < 0 || elapsedMs >= LIGHT_MS) return 0;
	const rise = Math.min(1, elapsedMs / 90);
	return rise * (1 - elapsedMs / LIGHT_MS) ** 1.6;
}
