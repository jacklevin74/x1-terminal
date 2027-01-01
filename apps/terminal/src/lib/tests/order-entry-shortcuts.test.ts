import { describe, expect, it } from "vitest";
import { getBookSizeInput } from "@/domain/trade/order/size";
import { getFillAlerts } from "@/lib/trade/fill-alerts";
import type { HistoryFill } from "@/lib/trade/fill-history";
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
	const input = { size: 3.45678, maxSize: 0, sizeMode: "base", price: 100, szDecimals: 2 } as const;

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
});

describe("getFillAlerts", () => {
	const fill = (tid: number, oid: number, sz: string, px: string) =>
		({ tid, oid, sz, px, coin: "BTC", side: "B", crossed: false }) as HistoryFill;

	it("skips known fills and joins the parts of one order", () => {
		const alerts = getFillAlerts([fill(3, 9, "1", "110"), fill(2, 9, "1", "100"), fill(1, 8, "5", "90")], new Set([1]));
		expect(alerts).toEqual([{ oid: 9, coin: "BTC", side: "buy", size: "2", price: "105", crossed: false }]);
	});
});
