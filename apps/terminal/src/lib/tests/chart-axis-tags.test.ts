import { expect, it } from "vitest";
import { layoutAroundMark } from "@/lib/chart/chart-lines";

it("keeps axis labels apart from each other and from the last price", () => {
	const items = [{ y: 96 }, { y: 99 }, { y: 101 }, { y: 104 }, { y: 300 }];
	const placed = layoutAroundMark(items, 100, 21, 500).map((item) => item.ly);
	const all = [...placed, 100].sort((a, b) => a - b);
	for (let i = 1; i < all.length; i++) expect(all[i] - all[i - 1]).toBeGreaterThanOrEqual(21);
	expect(placed).toContain(300);
});
