import type { BookLevel } from "@/lib/trade/orderbook";

export interface BookHover {
	side: "ask" | "bid";
	price: number;
	top: number;
	left: number | null;
	right: number | null;
}

export interface BookHoverStats {
	avgPrice: number;
	totalBase: number;
	totalQuote: number;
}

const CARD_ROOM = 240;
const CARD_GAP = 8;

export function isLevelInHover(hover: BookHover | null, side: "ask" | "bid", price: number): boolean {
	if (!hover || hover.side !== side) return false;
	return side === "ask" ? price <= hover.price : price >= hover.price;
}

export function getBookHoverStats(levels: BookLevel[], hover: BookHover): BookHoverStats | null {
	let totalBase = 0;
	let totalQuote = 0;
	for (const level of levels) {
		if (!isLevelInHover(hover, hover.side, level.price)) break;
		totalBase += level.size;
		totalQuote += level.size * level.price;
	}
	if (totalBase <= 0) return null;
	return { avgPrice: totalQuote / totalBase, totalBase, totalQuote };
}

export function getBookHoverAnchor(row: DOMRect, panel: DOMRect, viewportWidth: number) {
	const top = row.top + row.height / 2;
	if (panel.left - CARD_GAP - CARD_ROOM >= 0) return { top, left: null, right: viewportWidth - panel.left + CARD_GAP };
	return { top, left: panel.right + CARD_GAP, right: null };
}
