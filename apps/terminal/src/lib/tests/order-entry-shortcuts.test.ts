import { describe, expect, it } from "vitest";
import { getBookSizeInput, getSizeValueFromInput } from "@/domain/trade/order/size";
import { getTargetAmount, getTargetPrice } from "@/lib/trade/tpsl";

describe("typed gain and loss", () => {
	const long = { referencePrice: 100, side: "buy", size: 2, decimals: 2 } as const;

	it("turns a percent into a price on the right side", () => {
		expect(getTargetPrice({ ...long, type: "tp", unit: "percent", amount: "5" })).toBe("105.00");
		expect(getTargetPrice({ ...long, type: "sl", unit: "percent", amount: "5" })).toBe("95.00");
		expect(getTargetPrice({ ...long, side: "sell", type: "tp", unit: "percent", amount: "5" })).toBe("95.00");
		expect(getTargetPrice({ ...long, side: "sell", type: "sl", unit: "percent", amount: "5" })).toBe("105.00");
	});

	it("turns dollars into a price using the order size", () => {
		expect(getTargetPrice({ ...long, type: "tp", unit: "usd", amount: "30" })).toBe("115.00");
		expect(getTargetPrice({ ...long, type: "sl", unit: "usd", amount: "30" })).toBe("85.00");
	});

	it("gives no price for empty, impossible or sizeless input", () => {
		expect(getTargetPrice({ ...long, type: "tp", unit: "percent", amount: "" })).toBeNull();
		expect(getTargetPrice({ ...long, type: "sl", unit: "percent", amount: "150" })).toBeNull();
		expect(getTargetPrice({ ...long, size: 0, type: "tp", unit: "usd", amount: "30" })).toBeNull();
	});

	it("reads the amount back from the price", () => {
		expect(getTargetAmount({ ...long, type: "tp", unit: "percent" }, "105")).toBe("5");
		expect(getTargetAmount({ ...long, type: "sl", unit: "usd" }, "85")).toBe("30");
		expect(getTargetAmount({ ...long, type: "sl", unit: "usd" }, "")).toBe("");
	});
});

describe("getBookSizeInput", () => {
	const input = { size: 3.45678, maxSize: 0, sizeMode: "base", conversionPrice: 100, szDecimals: 2 } as const;

	it("uses the clicked size, capped at what the account can trade", () => {
		expect(getBookSizeInput(input)).toBe("3.45");
		expect(getBookSizeInput({ ...input, maxSize: 1.5 })).toBe("1.5");
	});

	it("keeps whole-unit sizes intact", () => {
		expect(getBookSizeInput({ ...input, size: 250, szDecimals: 0 })).toBe("250");
	});

	it("converts to the quote asset", () => {
		expect(getBookSizeInput({ ...input, sizeMode: "quote" })).toBe("345.00");
	});

	it.each([
		[250, 0, 0, 0.12345, 250],
		[250, 0, 0, 0.13, 250],
		[250, 0, 0, 0.00001234, 250],
		[3.45678, 0, 2, 0.3337, 3.45],
		[0.12345, 0, 5, 97_123.5, 0.12345],
		[250, 199.9, 0, 0.12345, 199],
		[1_000_000, 777_777, 0, 0.0000071, 777_777],
	])(
		"orders the clicked size %s in either size mode (max %s, %s decimals, mark %s)",
		(size, maxSize, szDecimals, mark, expected) => {
			for (const sizeMode of ["base", "quote"] as const) {
				const sizeInput = getBookSizeInput({ size, maxSize, sizeMode, conversionPrice: mark, szDecimals });
				expect(getSizeValueFromInput({ sizeInput, sizeMode, price: mark, szDecimals })).toBe(expected);
			}
		},
	);
});
