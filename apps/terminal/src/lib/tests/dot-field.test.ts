import { describe, expect, it } from "vitest";
import { buildDots, getLightAlpha, getLitDotCount, LIGHT_MS, pickLitDots } from "@/lib/ui/dot-field";

describe("dot field", () => {
	it.each(["field", "globe", "edges"] as const)("keeps %s dots inside the canvas and quiet", (shape) => {
		const dots = buildDots(shape, 320, 56);
		expect(dots.length).toBeGreaterThan(50);
		for (const dot of dots) {
			expect(dot.x).toBeGreaterThanOrEqual(0);
			expect(dot.x).toBeLessThanOrEqual(320);
			expect(dot.y).toBeLessThanOrEqual(56);
			expect(dot.alpha).toBeLessThan(0.5);
		}
	});

	it("draws the same field every time", () => {
		expect(buildDots("field", 320, 56)).toEqual(buildDots("field", 320, 56));
	});

	it("fades the field out toward the market stats", () => {
		const dots = buildDots("field", 320, 56);
		const sum = (from: number, to: number) =>
			dots.filter((dot) => dot.x >= from && dot.x < to).reduce((total, dot) => total + dot.alpha, 0);
		expect(sum(0, 80)).toBeLessThan(sum(240, 320) / 5);
	});

	it("lights more dots for bigger trades, up to a cap", () => {
		expect(getLitDotCount(0)).toBe(0);
		expect(getLitDotCount(Number.NaN)).toBe(0);
		expect(getLitDotCount(40)).toBe(1);
		expect(getLitDotCount(25_000)).toBe(3);
		expect(getLitDotCount(1e12)).toBe(7);
	});

	it("lights a cluster that exists in the field", () => {
		const dots = buildDots("field", 320, 56);
		const lit = pickLitDots(dots, 4, 77);
		expect(lit).toHaveLength(4);
		expect(lit.every((dot) => dots.includes(dot))).toBe(true);
		expect(pickLitDots([], 4, 77)).toEqual([]);
	});

	it("fades each light back to nothing", () => {
		expect(getLightAlpha(100)).toBeGreaterThan(getLightAlpha(1_000));
		expect(getLightAlpha(LIGHT_MS)).toBe(0);
		expect(getLightAlpha(-1)).toBe(0);
	});
});
