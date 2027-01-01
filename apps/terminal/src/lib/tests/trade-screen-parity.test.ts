import { describe, expect, it } from "vitest";
import { getDayRange, getFundingSeries, getPriceChange, widenDayRange } from "@/domain/market";
import { getEstimatedSlippage } from "@/lib/trade/slippage";
import { getSignedDistance } from "@/lib/trade/tpsl";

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

describe("getFundingSeries", () => {
	const HOUR = 3_600_000;
	const entries = [0, 1, 7, 8, 9].map((hour) => ({ time: hour * HOUR + 42, fundingRate: "0.0001" }));

	it("sums each interval and keeps a running total", () => {
		expect(getFundingSeries(entries, 8)).toEqual([
			{ time: 0, rate: 0.0003, cumulative: 0.0003 },
			{ time: 8 * HOUR, rate: 0.0002, cumulative: 0.0005 },
		]);
	});
});

describe("getEstimatedSlippage", () => {
	const asks = [
		{ px: "101", sz: "1", n: 1 },
		{ px: "103", sz: "1", n: 1 },
	];

	it("averages the fill across levels", () => {
		expect(getEstimatedSlippage(asks, 2, 100)).toEqual({ percent: 2, exceedsBook: false });
	});

	it("flags orders larger than the visible book", () => {
		expect(getEstimatedSlippage(asks, 5, 100)).toEqual({ percent: 2, exceedsBook: true });
	});

	it("has no estimate without a size or a book", () => {
		expect(getEstimatedSlippage(asks, 0, 100)).toBeNull();
		expect(getEstimatedSlippage(undefined, 1, 100)).toBeNull();
	});
});

describe("getSignedDistance", () => {
	it("follows the sign of the result, not the direction of the price", () => {
		expect(getSignedDistance(90, 100, 50)).toBeCloseTo(0.1);
		expect(getSignedDistance(110, 100, -50)).toBeCloseTo(-0.1);
		expect(getSignedDistance(null, 100, 50)).toBeNull();
	});
});
