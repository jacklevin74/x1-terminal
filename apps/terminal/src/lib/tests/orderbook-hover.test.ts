import { describe, expect, it } from "vitest";
import {
	type BookHover,
	getBookHoverAnchor,
	getBookHoverStats,
	getHoveredLevel,
	isLevelInHover,
} from "@/lib/trade/orderbook-hover";

const pointer: BookHover = { side: "ask", index: 1, center: 100, panelLeft: 300, panelRight: 550 };
const levels = [
	{ price: 10, size: 1, total: 1 },
	{ price: 12, size: 3, total: 4 },
	{ price: 15, size: 2, total: 6 },
];
describe("order book hover", () => {
	it.each(["bid", "ask"] as const)("sums %s levels from the spread through the row", (side) => {
		const book = side === "ask" ? levels : [...levels].reverse();
		const hover = { ...pointer, side, price: 12 };
		expect(getBookHoverStats(book, hover)).toEqual(
			side === "ask"
				? { totalQuote: 46, totalBase: 4, avgPrice: 11.5 }
				: { totalQuote: 66, totalBase: 5, avgPrice: 13.2 },
		);
		expect(isLevelInHover(hover, side === "ask" ? "bid" : "ask", 12)).toBe(false);
	});
	it("follows the same row after prices move and clears empty rows", () => {
		expect(getHoveredLevel(pointer, levels, [])?.price).toBe(12);
		expect(getHoveredLevel(pointer, levels.slice(1), [])?.price).toBe(15);
		expect(getHoveredLevel(pointer, levels.slice(2), [])).toBeNull();
		expect(getHoveredLevel(null, levels, levels)).toBeNull();
	});
	it("uses either side and clamps to the viewport", () => {
		const card = { width: 200, height: 80 };
		expect(getBookHoverAnchor(pointer, card, 900, 500)).toEqual({ left: 92, top: 60 });
		const nearLeft = { ...pointer, panelLeft: 10, panelRight: 250, center: 5 };
		expect(getBookHoverAnchor(nearLeft, card, 500, 500)).toEqual({ left: 258, top: 0 });
		expect(getBookHoverAnchor({ ...nearLeft, center: 499 }, card, 360, 500)).toEqual({ left: 160, top: 420 });
	});
});
