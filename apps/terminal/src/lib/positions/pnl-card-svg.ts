import geistMonoWoff2 from "@fontsource/geist-mono/files/geist-mono-latin-700-normal.woff2?inline";
import displayWoff2 from "@/assets/fonts/Geist-Regular.woff2?inline";
import {
	PROMPT_BLOCK,
	PROMPT_BLOCK_FILL,
	PROMPT_CHEVRON_PATH,
	PROMPT_GAP_RATIO,
	PROMPT_HEIGHT,
	PROMPT_WIDTH,
	WORD_HEIGHT,
	WORD_PATH,
} from "@/lib/brand/x1-logo-paths";
import type { PnlCardData } from "@/lib/positions/pnl-card";

const CARD_WIDTH = 1200;
const CARD_HEIGHT = 760;
const UP = "#2ee6a6";
const DOWN = "#ff5c6c";
const GROUND = "#07070a";
const FG = "rgba(255,255,255,0.95)";
const MUTED = "rgba(255,255,255,0.56)";
const FAINT = "rgba(255,255,255,0.32)";
const HAIRLINE = "rgba(255,255,255,0.08)";
const SITE = "terminal.x1.xyz";
const MINUS = "−";
const CAP = 0.71;

const WIDTH_CHARS =
	" !\"#$%&'()*+,-./0123456789:;<=>?@ABCDEFGHIJKLMNOPQRSTUVWXYZ[\\]^_`abcdefghijklmnopqrstuvwxyz{|}~\u2212\u00b7\u00d7$%";
const DISPLAY_WIDTHS = [
	250, 213, 346, 478, 629, 802, 620, 178, 274, 274, 430, 558, 201, 419, 201, 480, 663, 384, 619, 613, 615, 626, 593,
	524, 604, 593, 297, 297, 544, 540, 544, 559, 906, 668, 680, 703, 694, 603, 590, 700, 713, 270, 597, 640, 580, 877,
	743, 739, 650, 733, 672, 640, 552, 689, 667, 945, 606, 576, 544, 347, 455, 347, 426, 557, 248, 551, 595, 546, 595,
	561, 395, 594, 581, 244, 260, 590, 267, 877, 581, 573, 595, 595, 379, 520, 392, 575, 536, 819, 585, 537, 537, 389,
	264, 389, 523, 520, 201, 502, 629, 802,
];
const WIDTHS: Record<400 | 500 | 600, number[]> = { 400: DISPLAY_WIDTHS, 500: DISPLAY_WIDTHS, 600: DISPLAY_WIDTHS };

const BEARING_CHARS = "0123456789+\u2212$ABCDEFGHIJKLMNOPQRSTUVWXYZ";
const DISPLAY_BEARINGS = [
	50, 40, 60, 50, 30, 60, 50, 20, 40, 40, 40, 40, 55, 20, 92, 45, 92, 92, 92, 45, 92, 92, 67, 92, 92, 92, 92, 45, 92,
	45, 92, 55, 12, 77, 20, 38, 15, -6, 28,
];
const BEARINGS: Record<500 | 600, number[]> = { 500: DISPLAY_BEARINGS, 600: DISPLAY_BEARINGS };

function xml(text: string): string {
	return text.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);
}

function textWidth(text: string, size: number, weight: 400 | 500 | 600 = 400, tracking = 0): number {
	const table = WIDTHS[weight];
	let units = 0;
	let count = 0;
	for (const char of text) {
		const index = WIDTH_CHARS.indexOf(char);
		units += index === -1 ? 640 : (table[index] ?? 640);
		count += 1;
	}
	return (units / 1000) * size + tracking * size * Math.max(0, count - 1);
}

function inkX(x: number, text: string, size: number, weight: 500 | 600): number {
	const index = BEARING_CHARS.indexOf(text.charAt(0));
	return index === -1 ? x : x - ((BEARINGS[weight][index] ?? 0) / 1000) * size;
}

function fitSize(text: string, maxWidth: number, maxSize: number, weight: 400 | 500 | 600, tracking = 0): number {
	return Math.min(maxSize, Math.floor(maxWidth / textWidth(text, 1, weight, tracking)));
}

function capBaseline(centerY: number, size: number): number {
	return centerY + (CAP * size) / 2;
}

function formatRoe(roe: number): string {
	if (!Number.isFinite(roe)) return "n/a";
	const value = roe * 100;
	const digits = new Intl.NumberFormat("en-US", { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(
		Math.abs(value),
	);
	return `${value < 0 ? MINUS : "+"}${digits}%`;
}

function formatPnl(pnl: number): string {
	if (!Number.isFinite(pnl)) return "n/a";
	const digits = new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(
		Math.abs(pnl),
	);
	return `${pnl < 0 ? MINUS : "+"}$${digits}`;
}

function formatTradePnl(pnl: number): string {
	if (!Number.isFinite(pnl)) return "n/a";
	const digits = new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(
		Math.abs(pnl),
	);
	return `${pnl < 0 ? MINUS : "+"}${digits}`;
}

function formatLeverage(leverage: number): string {
	return Number.isFinite(leverage) && leverage > 0 ? `${leverage}x` : "n/a";
}

function fontStyle(): string {
	return `<style>@font-face{font-family:"X1 Card";src:url(${displayWoff2}) format("woff2");font-weight:100 900;}@font-face{font-family:"X1 Mono";src:url(${geistMonoWoff2}) format("woff2");font-weight:700;}text{font-family:"X1 Card";}.mono{font-family:"X1 Mono";font-weight:700;}</style>`;
}

// Same lockup as the app nav: prompt mark + "TERMINAL" (components/trade/header/x1-terminal-logo.tsx).
// `capTop` is the top of the capitals and `cap` is their height. The mark sits on the same baseline.
function logo(x: number, capTop: number, cap: number, wordColor: string): string {
	const markScale = cap / PROMPT_HEIGHT;
	const wordScale = cap / WORD_HEIGHT;
	const wordX = x + PROMPT_WIDTH * markScale + PROMPT_GAP_RATIO * cap;
	return [
		`<g transform="translate(${x} ${capTop}) scale(${markScale})"><path d="${PROMPT_CHEVRON_PATH}" fill="#ffffff"/><rect x="${PROMPT_BLOCK.x}" y="${PROMPT_BLOCK.y}" width="${PROMPT_BLOCK.width}" height="${PROMPT_BLOCK.height}" fill="${PROMPT_BLOCK_FILL}"/></g>`,
		`<path transform="translate(${wordX} ${capTop}) scale(${wordScale})" d="${WORD_PATH}" fill="${wordColor}"/>`,
	].join("");
}

function microLabel(x: number, y: number, label: string, color: string, anchor: "start" | "end" = "start"): string {
	return `<text x="${anchor === "start" ? inkX(x, label.toUpperCase(), 16, 500) : x + 0.96}" y="${y}" font-size="16" font-weight="500" letter-spacing="0.96" fill="${color}" text-anchor="${anchor}">${xml(label.toUpperCase())}</text>`;
}

function cardFrame(defs: string, body: string): string {
	return `<svg xmlns="http://www.w3.org/2000/svg" width="${CARD_WIDTH}" height="${CARD_HEIGHT}" viewBox="0 0 ${CARD_WIDTH} ${CARD_HEIGHT}">${fontStyle()}<defs>${defs}</defs>${body}</svg>`;
}

const ROE_MAX_RIGHT = 700;
const BLADES: { x: number; width: number; opacity: number }[] = [
	{ x: 690, width: 120, opacity: 0.1 },
	{ x: 780, width: 70, opacity: 0.16 },
	{ x: 850, width: 150, opacity: 0.22 },
	{ x: 940, width: 60, opacity: 0.3 },
	{ x: 1010, width: 130, opacity: 0.42 },
	{ x: 1100, width: 170, opacity: 0.55 },
];
const BLADE_LEAN = 150;

// Slanted glass panes, each with one lit edge. They lean right for a gain and left for a loss.
// The light is three opaque shapes under one blur. The masks fade the art toward the text and the footer.
function blades(gain: boolean): { defs: string; body: string } {
	const deep = gain ? "#0a3a3c" : "#4a0f22";
	const mid = gain ? UP : DOWN;
	const core = gain ? "#dcfff0" : "#ffe1d6";
	const hot = gain ? "#f4fffa" : "#fff6f1";
	const lean = gain ? -BLADE_LEAN : BLADE_LEAN;
	const top = -20;
	const bottom = CARD_HEIGHT + 20;
	const panes = BLADES.map((blade) => {
		const xt = blade.x - lean / 2;
		const xb = blade.x + lean / 2;
		const w = blade.width;
		return (
			`<polygon points="${xt},${top} ${xt + w},${top} ${xb + w},${bottom} ${xb},${bottom}" fill="url(#blade-pane)" opacity="${blade.opacity}"/>` +
			`<line x1="${xt + w}" y1="${top}" x2="${xb + w}" y2="${bottom}" stroke="url(#blade-edge)" stroke-width="1.5" opacity="${Math.min(1, blade.opacity * 2.2)}"/>`
		);
	}).join("");
	const lightY = gain ? 210 : 550;
	const size = `width="${CARD_WIDTH}" height="${CARD_HEIGHT}"`;
	const defs = [
		`<filter id="blade-blur" filterUnits="userSpaceOnUse" x="-600" y="-600" width="2400" height="1960" color-interpolation-filters="sRGB"><feGaussianBlur stdDeviation="80"/></filter>`,
		`<linearGradient id="blade-fade-x" gradientUnits="userSpaceOnUse" x1="560" y1="0" x2="800" y2="0"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#fff"/></linearGradient>`,
		`<linearGradient id="blade-fade-y" gradientUnits="userSpaceOnUse" x1="0" y1="480" x2="0" y2="720"><stop offset="0" stop-color="#fff"/><stop offset="1" stop-color="#fff" stop-opacity="0.45"/></linearGradient>`,
		`<mask id="blade-mask-x" maskUnits="userSpaceOnUse" x="0" y="0" ${size}><rect ${size} fill="url(#blade-fade-x)"/></mask>`,
		`<mask id="blade-mask-y" maskUnits="userSpaceOnUse" x="0" y="0" ${size}><rect ${size} fill="url(#blade-fade-y)"/></mask>`,
		`<linearGradient id="blade-pane" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="${deep}" stop-opacity="0.1"/><stop offset="1" stop-color="${mid}"/></linearGradient>`,
		`<linearGradient id="blade-edge" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="0" y2="${CARD_HEIGHT}"><stop offset="0" stop-color="${hot}" stop-opacity="0"/><stop offset="${gain ? 0.3 : 0.7}" stop-color="${hot}"/><stop offset="1" stop-color="${hot}" stop-opacity="0"/></linearGradient>`,
	].join("");
	const light = `<g filter="url(#blade-blur)" opacity="0.5"><ellipse cx="1120" cy="${lightY}" rx="260" ry="200" fill="${deep}"/><ellipse cx="1170" cy="${lightY}" rx="130" ry="120" fill="${mid}"/><ellipse cx="1200" cy="${lightY}" rx="50" ry="60" fill="${core}"/></g>`;
	const body = `<g mask="url(#blade-mask-y)"><g mask="url(#blade-mask-x)">${light}${panes}</g></g>`;
	return { defs, body };
}

export function buildPnlCardSvg(data: PnlCardData): string {
	const gain = Number.isFinite(data.pnl) ? data.pnl >= 0 : data.roe >= 0;
	const accent = gain ? UP : DOWN;
	const trade = data.trade;
	const hero = trade ? formatTradePnl(data.pnl) : formatRoe(data.roe);
	const pnl = formatPnl(data.pnl);
	const left = 64;
	const right = CARD_WIDTH - 64;
	const parts: string[] = [];
	parts.push(`<rect width="${CARD_WIDTH}" height="${CARD_HEIGHT}" fill="${GROUND}"/>`);
	const art = blades(gain);
	parts.push(art.body);
	parts.push(logo(left, 65, 18, FG));
	parts.push(microLabel(right, capBaseline(74, 16), trade ? "Trade snapshot" : "Position snapshot", MUTED, "end"));

	const symbolSize = fitSize(data.symbol, 640, 40, 600);
	parts.push(
		`<text x="${inkX(left, data.symbol, symbolSize, 600)}" y="214" font-size="${symbolSize}" font-weight="600" fill="${FG}">${xml(data.symbol)}</text>`,
	);
	const dexSuffix = data.dex ? `  ${data.dex.slice(0, 20).toUpperCase()}` : "";
	const sideLine = trade
		? `${trade.direction.toUpperCase()}${dexSuffix}`
		: `${data.side} ${formatLeverage(data.leverage).toUpperCase()}${dexSuffix}`;
	parts.push(
		`<text x="${inkX(left, sideLine, 20, 600)}" y="262" font-size="20" font-weight="600" letter-spacing="1.2" fill="${accent}">${xml(sideLine)}</text>`,
	);
	const heroSize = fitSize(hero, ROE_MAX_RIGHT - left, 156, 600, -0.02);
	parts.push(
		`<text x="${inkX(left, hero, heroSize, 600)}" y="430" font-size="${heroSize}" font-weight="600" letter-spacing="${-0.02 * heroSize}" fill="${accent}">${xml(hero)}</text>`,
	);
	if (trade) {
		parts.push(microLabel(left, 500, `Realized PNL (${trade.quote})`, MUTED));
	} else {
		const pnlLabelWidth = textWidth("UNREALIZED PNL", 16, 500, 0.06);
		parts.push(microLabel(left, 500, "Unrealized PNL", MUTED));
		parts.push(
			`<text x="${left + pnlLabelWidth + 16}" y="500" font-size="28" font-weight="500" fill="${accent}">${xml(pnl)}</text>`,
		);
	}
	const columns = trade
		? [
				{ label: "Fill price", value: data.entryPrice },
				{ label: "Size", value: trade.size },
				{ label: "Fee", value: trade.fee },
			]
		: [
				{ label: "Entry price", value: data.entryPrice },
				{ label: "Mark price", value: data.markPrice },
			];
	let columnX = left;
	for (const column of columns) {
		parts.push(microLabel(columnX, 588, column.label, MUTED));
		parts.push(
			`<text x="${inkX(columnX, column.value, 30, 500)}" y="628" font-size="30" font-weight="500" fill="${FG}">${xml(column.value)}</text>`,
		);
		columnX +=
			Math.max(textWidth(column.label.toUpperCase(), 16, 500, 0.06), textWidth(column.value, 30, 500), 200) + 72;
	}
	parts.push(`<rect x="${left}" y="672" width="${right - left}" height="1" fill="${HAIRLINE}"/>`);
	parts.push(
		`<text x="${inkX(left, SITE, 26, 500)}" y="718" font-size="26" font-weight="500" fill="${FG}">${SITE}</text>`,
	);
	parts.push(
		`<text x="${right}" y="716" font-size="15" fill="${FAINT}" text-anchor="end">${xml(data.timestamp)}</text>`,
	);
	return cardFrame(art.defs, parts.join(""));
}
