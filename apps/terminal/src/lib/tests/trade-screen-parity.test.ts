import { describe, expect, it } from "vitest";
import { getDayRange, getPriceChange, widenDayRange } from "@/domain/market";

describe("24h market stats", () => {
	it("takes the highest high and lowest low", () => {
		const range = getDayRange([
			{ h: "101.5", l: "99" },
			{ h: "1020", l: "98.25" },
			{ h: "103", l: "100" },
		]);
		expect(range).toEqual({ high: "1020", low: "98.25" });
		expect(getDayRange([])).toBeNull();
	});

	it("widens the range when the live price leaves it", () => {
		const range = { high: "105", low: "95" };
		expect(widenDayRange(range, "106.5")).toEqual({ high: "106.5", low: "95" });
		expect(widenDayRange(range, "94")).toEqual({ high: "105", low: "94" });
		expect(widenDayRange(range, null)).toEqual(range);
	});

	it("returns the price change as an exact string", () => {
		expect(getPriceChange("0.3", "0.1")).toBe("-0.2");
		expect(getPriceChange(null, "0.1")).toBeNull();
	});
});
