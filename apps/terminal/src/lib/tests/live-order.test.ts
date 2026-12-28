import { expect, it } from "vitest";
import { ADVANCED_ORDER_TYPES, SPOT_ALLOWED_TYPES } from "@/config/trade";
import { chasePrice, type TrackingSettings, trackingOrder, trailingPrice } from "@/lib/trade/live-order";

const buy: TrackingSettings = { buy: true, mode: "chase", bound: 110, percent: false, distance: 2, decimals: 3 };
const sell = { ...buy, buy: false, bound: 90 };
it("offers take triggers and trailing stops only on perpetuals", () => {
	for (const type of ["takeProfitLimit", "takeProfitMarket", "trailingStop"] as const) {
		expect(ADVANCED_ORDER_TYPES).toContain(type);
		expect(SPOT_ALLOWED_TYPES).not.toContain(type);
	}
	expect(SPOT_ALLOWED_TYPES).toContain("chase");
});
it("chases by one tick without crossing or improving against itself", () => {
	expect(chasePrice(100, 101, buy)).toBe(100.01);
	expect(chasePrice(100, 101, sell)).toBe(100.99);
	expect(chasePrice(100, 100.01, buy)).toBe(100);
	expect(chasePrice(100, 100.01, sell)).toBe(100.01);
	expect(chasePrice(100, 101, buy, 100)).toBe(100);
	expect(chasePrice(99, 100, sell)).toBe(99.999);
	expect(chasePrice(100, 100, buy)).toBeNull();
});
it("respects bounds and asset precision", () => {
	expect(chasePrice(111, 112, buy)).toBe(110);
	expect(chasePrice(80, 81, sell)).toBe(90);
	expect(chasePrice(10, 11, { ...buy, decimals: 1 })).toBe(10.1);
	expect(chasePrice(100, 101, { ...buy, bound: 0 })).toBeNull();
});
it("ratchets sell stops up and buy stops down", () => {
	expect(trailingPrice(100, sell)).toBe(98);
	expect(trailingPrice(96, sell, 98)).toBe(98);
	expect(trailingPrice(105, sell, 98)).toBe(103);
	expect(trailingPrice(100, buy)).toBe(102);
	expect(trailingPrice(105, buy, 102)).toBe(102);
	expect(trailingPrice(90, buy, 102)).toBe(92);
	expect(trailingPrice(150, { ...sell, percent: true })).toBe(147);
	expect(trailingPrice(1, sell)).toBeNull();
	expect(trailingPrice(100, { ...buy, percent: true, distance: 100 })).toBeNull();
});
it("builds ALO and exchange stop orders with unique client IDs and remaining size", () => {
	expect(trackingOrder(buy, 0, "1", false, 100, "0x11")).toEqual({
		a: 0,
		b: true,
		c: "0x11",
		r: false,
		p: "100",
		s: "1",
		t: { limit: { tif: "Alo" } },
	});
	expect(trackingOrder({ ...sell, mode: "trailingStop" }, 0, "0.5", true, 102, "0x22")).toEqual({
		a: 0,
		b: false,
		c: "0x22",
		r: true,
		p: "102",
		s: "0.5",
		t: { trigger: { isMarket: true, triggerPx: "102", tpsl: "sl" } },
	});
});
