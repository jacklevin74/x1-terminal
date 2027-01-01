// @vitest-environment jsdom
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { useTradingViewLines } from "@/components/trade/chart/use-tradingview-lines";
import type { IChartingLibraryWidget } from "@/types/charting_library";

const state = vi.hoisted(() => ({
	connected: true,
	position: { szi: "1", entryPx: "100", liquidationPx: "80", unrealizedPnl: "5" },
	orders: [
		{
			oid: 1,
			coin: "BTC",
			side: "A",
			isTrigger: true,
			triggerPx: "90",
			limitPx: "90",
			sz: "1",
			orderType: "Stop Market",
			reduceOnly: true,
			isPositionTpsl: true,
			triggerCondition: "Price below 90",
		},
	],
}));
vi.mock("@/hooks/use-trading-account", () => ({
	useTradingAccount: () => ({ address: `0x${"ab".repeat(20)}`, isConnected: state.connected }),
}));
vi.mock("@/lib/hyperliquid", () => ({
	useUserPositions: () => ({ getPosition: () => state.position }),
	useSubscription: () => ({ data: { user: `0x${"ab".repeat(20)}`, orders: state.orders } }),
}));

function fakeChart() {
	const chart = { createPositionLine: vi.fn() };
	return { chart, widget: { activeChart: () => chart } as unknown as IChartingLibraryWidget };
}

it("returns position, liquidation and orders as overlay tags and draws nothing in the chart", async () => {
	const { chart, widget } = fakeChart();
	let tags: ReturnType<typeof useTradingViewLines> = [];
	function Harness() {
		tags = useTradingViewLines(widget, "BTC");
		return null;
	}
	const root = createRoot(document.createElement("div"));
	await act(async () => root.render(createElement(Harness)));
	expect(tags.map((tag) => [tag.body, tag.price])).toEqual([
		["PNL $5.00", 100],
		["Liq. 80", 80],
		[expect.any(String), 90],
	]);
	state.connected = false;
	await act(async () => root.render(createElement(Harness)));
	expect(tags).toEqual([]);
	expect(chart.createPositionLine).not.toHaveBeenCalled();
	await act(async () => root.unmount());
	state.connected = true;
});

it("hides all trading lines and restores them", async () => {
	const { useChartMarksStore } = await import("@/stores/use-chart-marks-store");
	useChartMarksStore.setState({ hidden: false });
	const { widget } = fakeChart();
	let tags: ReturnType<typeof useTradingViewLines> = [];
	function Harness() {
		tags = useTradingViewLines(widget, "BTC");
		return null;
	}
	const root = createRoot(document.createElement("div"));
	await act(async () => root.render(createElement(Harness)));
	expect(tags).toHaveLength(3);
	await act(async () => useChartMarksStore.setState({ hidden: true }));
	expect(tags).toEqual([]);
	await act(async () => useChartMarksStore.setState({ hidden: false }));
	expect(tags).toHaveLength(3);
	await act(async () => root.unmount());
});
