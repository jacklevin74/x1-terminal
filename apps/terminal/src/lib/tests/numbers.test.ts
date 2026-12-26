import { describe, expect, it } from "vitest";
import { formatSizeForOrder } from "@/domain/trade/orders";
import {
	clampInt,
	floor,
	floorToDecimals,
	floorToString,
	formatDecimalFloor,
	limitDecimalInput,
	toNumber,
	toNumberOrZero,
} from "@/lib/trade/numbers";

describe("trade numbers", () => {
	it("parses numbers from strings and returns null for invalid input", () => {
		expect(toNumber(1.5)).toBe(1.5);
		expect(toNumber("2.5")).toBe(2.5);
		expect(toNumber("nope")).toBeNull();
		expect(toNumber(null)).toBeNull();
		expect(toNumber(Number.POSITIVE_INFINITY)).toBeNull();
		expect(toNumber(Number.NaN)).toBeNull();
		expect(toNumber("  ")).toBeNull();
	});

	it("parses numbers with zero fallback", () => {
		expect(toNumberOrZero("2.5")).toBe(2.5);
		expect(toNumberOrZero("nope")).toBe(0);
		expect(toNumberOrZero(null)).toBe(0);
		expect(toNumberOrZero(undefined)).toBe(0);
	});

	it("clamps integers to bounds", () => {
		expect(clampInt(3.6, 1, 5)).toBe(4);
		expect(clampInt(-10, 1, 5)).toBe(1);
		expect(clampInt(10, 1, 5)).toBe(5);
	});

	it("floors decimals correctly", () => {
		expect(floorToDecimals(1.239, 2)).toBe(1.23);
		expect(formatDecimalFloor(1.239, 2)).toBe("1.23");
	});

	it("truncates negative values toward zero so a signed size never grows", () => {
		expect(floor(-1.29, 1)).toBe(-1.2);
		expect(floorToDecimals(-1.29, 1)).toBe(-1.2);
		expect(floorToString(-1.29, 1)).toBe("-1.2");
		expect(formatDecimalFloor(-1.29, 1)).toBe("-1.2");
		expect(floorToString(-0.0004, 3)).toBe("0.000");
		expect(formatDecimalFloor(-0.0004, 3)).toBe("0");
	});

	it("floors to a string without a float round trip", () => {
		expect(floorToString("12345678901234567.123456789", 8)).toBe("12345678901234567.12345678");
		expect(floorToString("0.123456789012345678", 18)).toBe("0.123456789012345678");
		expect(floorToString("0.00000001", 8)).toBe("0.00000001");
		expect(floorToString(1.239, 2)).toBe("1.23");
		expect(floorToString(5, 2)).toBe("5.00");
		expect(floorToString(null, 2)).toBe("0");
		expect(floorToString("nope", 2)).toBe("0");
	});

	it("keeps integer zeros when a size has no decimals", () => {
		expect(formatDecimalFloor(100, 0)).toBe("100");
		expect(formatDecimalFloor("250.9", 0)).toBe("250");
		expect(formatDecimalFloor(0, 0)).toBe("0");
		expect(formatDecimalFloor(1200, 2)).toBe("1200");
		expect(formatDecimalFloor(10.5, 2)).toBe("10.5");
		expect(formatDecimalFloor(0, 2)).toBe("0");
		expect(formatSizeForOrder(250, 0)).toBe("250");
		expect(formatSizeForOrder(1000, 0)).toBe("1000");
	});

	it("limits decimal input and drops the separator when no decimals are allowed", () => {
		expect(limitDecimalInput("12.345", 2)).toBe("12.34");
		expect(limitDecimalInput("12.", 2)).toBe("12.");
		expect(limitDecimalInput("12", 0)).toBe("12");
		expect(limitDecimalInput("12.5", 0)).toBe("12");
		expect(limitDecimalInput("12.", 0)).toBe("12");
		expect(limitDecimalInput("", 0)).toBe("");
	});
});
