import { describe, expect, it } from "vitest";
import { getCoverLevel, getFadeOut } from "@/lib/ui/chart-cover";

describe("chart cover", () => {
	it("shows no dots on quick loads and brings them up slowly after that", () => {
		expect(getCoverLevel(0)).toBe(0);
		expect(getCoverLevel(150)).toBe(0);
		expect(getCoverLevel(400)).toBeGreaterThan(0);
		expect(getCoverLevel(400)).toBeLessThan(1);
		expect(getCoverLevel(2_000)).toBe(1);
	});

	it("is gone within 200ms once the chart is ready", () => {
		expect(getFadeOut(0)).toBe(1);
		expect(getFadeOut(90)).toBeCloseTo(0.5);
		expect(getFadeOut(200)).toBe(0);
	});
});
