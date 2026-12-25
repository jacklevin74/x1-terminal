import type { BookLevel } from "@/lib/trade/orderbook";

export interface BookHover {
	side: "ask" | "bid";
	index: number;
	center: number;
	panelLeft: number;
	panelRight: number;
}

export function getHoveredLevel(hover: BookHover | null, asks: BookLevel[], bids: BookLevel[]) {
	if (!hover) return null;
	const level = (hover.side === "ask" ? asks : bids)[hover.index];
	return level ? { ...hover, price: level.price } : null;
}

export interface BookHoverStats {
	avgPrice: number;
	totalBase: number;
	totalQuote: number;
}

const CARD_GAP = 8;

export function isLevelInHover(
	hover: (BookHover & { price: number }) | null,
	side: "ask" | "bid",
	price: number,
): boolean {
	if (!hover || hover.side !== side) return false;
	return side === "ask" ? price <= hover.price : price >= hover.price;
}

export function getBookHoverStats(levels: BookLevel[], hover: BookHover & { price: number }): BookHoverStats | null {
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

export function getBookHoverAnchor(
	hover: BookHover,
	card: Pick<DOMRect, "width" | "height">,
	viewportWidth: number,
	viewportHeight: number,
) {
	const left = hover.panelLeft - CARD_GAP - card.width;
	const right = hover.panelRight + CARD_GAP;
	const clamp = (value: number, max: number) => Math.max(0, Math.min(value, max));
	return {
		left: clamp(left >= 0 ? left : right, viewportWidth - card.width),
		top: clamp(hover.center - card.height / 2, viewportHeight - card.height),
	};
}
