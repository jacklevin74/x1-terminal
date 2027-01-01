import { describe, expect, it } from "vitest";
import { inferPriceScaleFromMids } from "@/lib/chart/symbol";
import { getMarketPriceDecimals } from "@/lib/trade/price-decimals";

describe("getMarketPriceDecimals", () => {
	it.each([
		["49171.9", 5, false, 0],
		["123456", 5, false, 0],
		["3456.78", 4, false, 1],
		["172.31", 2, false, 2],
		["2.4512", 0, false, 4],
		["0.16231", 0, false, 5],
		["0.0023456", 0, false, 6],
		["0.0023456", 0, true, 7],
		["12.345", 5, false, 1],
	])("uses the exchange tick for %s", (price, szDecimals, isSpot, expected) => {
		expect(getMarketPriceDecimals(price, szDecimals, isSpot)).toBe(expected);
	});

	it("falls back to cents without a price", () => {
		expect(getMarketPriceDecimals(undefined)).toBe(2);
		expect(getMarketPriceDecimals("0", 5)).toBe(1);
	});

	it("gives the chart the same scale", () => {
		expect(inferPriceScaleFromMids("BTC", { BTC: "49168.5" }, 5)).toBe(1);
		expect(inferPriceScaleFromMids("SOL", { SOL: "172.31" }, 2)).toBe(100);
	});
});
