import { describe, expect, it } from "vitest";
import { calculateSlPrice, calculateTpPrice } from "@/lib/trade/tpsl";

describe("tpsl percent prices", () => {
	it("derives TP and SL prices from a percent offset", () => {
		expect(calculateTpPrice(100, "buy", 10, 2)).toBe("110.00");
		expect(calculateTpPrice(100, "sell", 10, 2)).toBe("90.00");
		expect(calculateSlPrice(100, "buy", 10, 2)).toBe("90.00");
		expect(calculateSlPrice(100, "sell", 10, 2)).toBe("110.00");
		expect(calculateTpPrice(100, "buy", 150, 2)).toBe("250.00");
	});

	it("returns null instead of a zero or negative price", () => {
		expect(calculateTpPrice(100, "sell", 100, 2)).toBeNull();
		expect(calculateTpPrice(100, "sell", 150, 2)).toBeNull();
		expect(calculateSlPrice(100, "buy", 100, 2)).toBeNull();
		expect(calculateSlPrice(100, "buy", 250, 2)).toBeNull();
		expect(calculateSlPrice("0.001", "buy", 99, 2)).toBeNull();
	});

	it("returns null for missing reference price or percent", () => {
		expect(calculateTpPrice(0, "buy", 10, 2)).toBeNull();
		expect(calculateSlPrice(100, "buy", 0, 2)).toBeNull();
	});
});
