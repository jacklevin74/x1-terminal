// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Bar, LibrarySymbolInfo, ResolutionString } from "@/types/charting_library";

afterEach(() => {
	vi.useRealTimers();
	vi.restoreAllMocks();
});

const SYMBOL_INFO = {
	name: "ETH/USD",
	ticker: "ETH",
} as LibrarySymbolInfo;

const RESOLUTION = "1" as ResolutionString;

const LISTENER_GUID = "test-listener";

const LIVE_BAR: Bar = { time: 1_000_000, open: 100, high: 110, low: 90, close: 105, volume: 500 };
const DIFFERENT_BAR: Bar = { time: 999_000, open: 95, high: 105, low: 85, close: 100, volume: 300 };

function makeStore(opts: { streamLastBar?: Bar; cachedBar?: Bar; invokeTick?: boolean } = {}) {
	const { streamLastBar, cachedBar, invokeTick = false } = opts;

	const streams: Record<string, { lastBar?: Bar }> = {
		"ETH:1m": streamLastBar ? { lastBar: streamLastBar } : {},
	};

	return {
		getState: () => ({
			streams,
			lastBarCache: {} as Record<string, Bar>,
			subscribe: vi.fn(
				(
					_key: string,
					_coin: string,
					_interval: unknown,
					_listenerId: string,
					onTick: (bar: Bar) => void,
					_onReset: () => void,
				) => {
					if (invokeTick && streamLastBar) {
						onTick(streamLastBar);
					}
				},
			),
			unsubscribe: vi.fn(),
			setLastBar: vi.fn(),
			getLastBar: vi.fn((_key: string) => cachedBar),
		}),
	};
}

vi.mock("@/lib/chart/store", () => ({
	getCandleStore: vi.fn(),
	streamKey: (coin: string, interval: string) => `${coin}:${interval}`,
}));

vi.mock("@/lib/hyperliquid", () => ({
	getInfoClient: vi.fn(() => ({})),
	getDisplayInfoClient: vi.fn(() => ({})),
}));

vi.mock("@/lib/chart/resolution", () => ({
	resolutionToInterval: vi.fn(() => "1m"),
}));

vi.mock("@/lib/chart/symbol", () => ({
	coinFromSymbolName: vi.fn((name: string) => name),
	inferPriceScaleFromMids: vi.fn(() => 100),
	symbolFromCoin: vi.fn((coin: string) => coin),
}));

describe("datafeed subscribeBars – last-bar replay deduplication", () => {
	it("calls onTick exactly once when stream replay and cache have the same bar", async () => {
		const { getCandleStore } = await import("@/lib/chart/store");
		const store = makeStore({ streamLastBar: LIVE_BAR, cachedBar: LIVE_BAR, invokeTick: true });
		vi.mocked(getCandleStore).mockReturnValue(store as unknown as ReturnType<typeof getCandleStore>);

		const { createDatafeed } = await import("@/components/trade/chart/datafeed");
		const datafeed = createDatafeed();
		const onTick = vi.fn();

		datafeed.subscribeBars(SYMBOL_INFO, RESOLUTION, onTick, LISTENER_GUID, vi.fn());

		expect(onTick).toHaveBeenCalledTimes(1);
		expect(onTick).toHaveBeenCalledWith(LIVE_BAR);
		datafeed.unsubscribeBars(LISTENER_GUID);
	});

	it("calls onTick once for the cached bar when the live stream has no replay", async () => {
		const { getCandleStore } = await import("@/lib/chart/store");
		const store = makeStore({ cachedBar: LIVE_BAR, invokeTick: false });
		vi.mocked(getCandleStore).mockReturnValue(store as unknown as ReturnType<typeof getCandleStore>);

		const { createDatafeed } = await import("@/components/trade/chart/datafeed");
		const datafeed = createDatafeed();
		const onTick = vi.fn();

		datafeed.subscribeBars(SYMBOL_INFO, RESOLUTION, onTick, LISTENER_GUID, vi.fn());

		expect(onTick).toHaveBeenCalledTimes(1);
		expect(onTick).toHaveBeenCalledWith(LIVE_BAR);
		datafeed.unsubscribeBars(LISTENER_GUID);
	});

	it("calls onTick twice when stream bar differs from cached bar", async () => {
		const { getCandleStore } = await import("@/lib/chart/store");
		const store = makeStore({ streamLastBar: LIVE_BAR, cachedBar: DIFFERENT_BAR, invokeTick: true });
		vi.mocked(getCandleStore).mockReturnValue(store as unknown as ReturnType<typeof getCandleStore>);

		const { createDatafeed } = await import("@/components/trade/chart/datafeed");
		const datafeed = createDatafeed();
		const onTick = vi.fn();

		datafeed.subscribeBars(SYMBOL_INFO, RESOLUTION, onTick, LISTENER_GUID, vi.fn());

		expect(onTick).toHaveBeenCalledTimes(2);
		datafeed.unsubscribeBars(LISTENER_GUID);
	});
});

const candle = (t: number, c: string) => ({ t, o: "100", h: "110", l: "90", c, v: "500" });
async function activeFeed(snapshot: () => Promise<ReturnType<typeof candle>[]>) {
	const { getCandleStore } = await import("@/lib/chart/store");
	const { getDisplayInfoClient } = await import("@/lib/hyperliquid");
	const state = makeStore({ cachedBar: { ...LIVE_BAR, time: 60000 } }).getState();
	vi.mocked(getCandleStore).mockReturnValue({ getState: () => state } as unknown as ReturnType<typeof getCandleStore>);
	const candleSnapshot = vi.fn(snapshot);
	vi.mocked(getDisplayInfoClient).mockReturnValue({ candleSnapshot } as unknown as ReturnType<
		typeof getDisplayInfoClient
	>);
	const { createDatafeed } = await import("@/components/trade/chart/datafeed");
	const feed = createDatafeed();
	const tick = vi.fn(),
		reset = vi.fn();
	feed.subscribeBars(SYMBOL_INFO, RESOLUTION, tick, LISTENER_GUID, reset);
	const push = state.subscribe.mock.calls[0][4];
	return { tick, reset, push, candleSnapshot, stop: () => feed.unsubscribeBars(LISTENER_GUID) };
}

it("updates the visible candle on focus without clearing history or refreshing twice", async () => {
	vi.useFakeTimers();
	const feed = await activeFeed(async () => [candle(60000, "108")]);
	try {
		window.dispatchEvent(new Event("focus"));
		document.dispatchEvent(new Event("visibilitychange"));
		await vi.advanceTimersByTimeAsync(1);
		expect(feed.candleSnapshot).toHaveBeenCalledTimes(1);
		expect(feed.tick.mock.calls.map(([bar]) => bar.close)).toEqual([105, 108]);
		expect(feed.reset).not.toHaveBeenCalled();
	} finally {
		feed.stop();
	}
	await vi.advanceTimersByTimeAsync(1100);
	window.dispatchEvent(new Event("focus"));
	expect(feed.candleSnapshot).toHaveBeenCalledTimes(1);
});

it("keeps the last chart visible and appends missing candles before the latest live update", async () => {
	vi.useFakeTimers();
	const visibility = vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
	const feed = await activeFeed(async () => [candle(180000, "107"), candle(120000, "106")]);
	try {
		feed.push({ ...LIVE_BAR, time: 180000, close: 108 });
		visibility.mockReturnValue("visible");
		document.dispatchEvent(new Event("visibilitychange"));
		feed.push({ ...LIVE_BAR, time: 180000, close: 109 });
		expect(feed.tick).toHaveBeenCalledTimes(1);
		await vi.advanceTimersByTimeAsync(1);
		expect(feed.tick.mock.calls.map(([bar]) => [bar.time, bar.close])).toEqual([
			[60000, 105],
			[120000, 106],
			[180000, 109],
		]);
		expect(feed.reset).not.toHaveBeenCalled();
	} finally {
		feed.stop();
	}
});

it("ignores late refresh results after switching symbols", async () => {
	vi.useFakeTimers();
	const feed = await activeFeed(async () => [candle(60000, "109")]);
	window.dispatchEvent(new Event("focus"));
	feed.stop();
	await vi.advanceTimersByTimeAsync(1);
	expect(feed.tick).toHaveBeenCalledTimes(1);
});

it("continues live updates if background history requests fail", async () => {
	vi.useFakeTimers();
	const feed = await activeFeed(async () => {
		throw Error("offline");
	});
	try {
		window.dispatchEvent(new Event("focus"));
		feed.push({ ...LIVE_BAR, time: 60000, close: 109 });
		await vi.advanceTimersByTimeAsync(7000);
		expect(feed.tick).toHaveBeenLastCalledWith(expect.objectContaining({ close: 109 }));
		expect(feed.reset).not.toHaveBeenCalled();
	} finally {
		feed.stop();
	}
});

it("returns older candles when the chart widens without rolling back the live cursor", async () => {
	const { getCandleStore } = await import("@/lib/chart/store");
	const { getDisplayInfoClient } = await import("@/lib/hyperliquid");
	const state = makeStore({ cachedBar: LIVE_BAR }).getState();
	vi.mocked(getCandleStore).mockReturnValue({ getState: () => state } as unknown as ReturnType<typeof getCandleStore>);
	vi.mocked(getDisplayInfoClient).mockReturnValue({
		candleSnapshot: async () => [{ t: 60000, o: "100", h: "101", l: "98", c: "99", v: "10" }],
	} as unknown as ReturnType<typeof getDisplayInfoClient>);
	const { createDatafeed } = await import("@/components/trade/chart/datafeed");
	const feed = createDatafeed();
	const bars = await new Promise<Bar[]>((resolve, reject) =>
		feed.getBars(SYMBOL_INFO, RESOLUTION, { from: 0, to: 120, countBack: 2, firstDataRequest: false }, resolve, reject),
	);
	expect(bars.map((bar) => bar.time)).toEqual([60000]);
	expect(state.setLastBar).not.toHaveBeenCalled();
});

it.each([false, true])(
	"replays the freshest price on same-candle return (tick during fetch: %s)",
	async (tickDuringFetch) => {
		const { getCandleStore } = await import("@/lib/chart/store");
		const { getDisplayInfoClient } = await import("@/lib/hyperliquid");
		const state = makeStore().getState();
		const key = "ETH:1";
		const cached: Bar = { ...LIVE_BAR, time: 60000, close: 100 };
		state.lastBarCache[key] = cached;
		state.getLastBar.mockImplementation((id) => state.lastBarCache[id]);
		state.setLastBar.mockImplementation((id: string, bar: Bar) => {
			state.lastBarCache[id] = bar;
		});
		vi.mocked(getCandleStore).mockReturnValue({ getState: () => state } as unknown as ReturnType<
			typeof getCandleStore
		>);
		vi.mocked(getDisplayInfoClient).mockReturnValue({
			candleSnapshot: async () => {
				if (tickDuringFetch) state.setLastBar(key, { ...cached, close: 109 });
				return [{ t: 60000, o: "100", h: "110", l: "90", c: "105", v: "500" }];
			},
		} as unknown as ReturnType<typeof getDisplayInfoClient>);
		const { createDatafeed } = await import("@/components/trade/chart/datafeed");
		const feed = createDatafeed();
		const bars = await new Promise<Bar[]>((resolve, reject) =>
			feed.getBars(
				SYMBOL_INFO,
				RESOLUTION,
				{ from: 0, to: 120, countBack: 2, firstDataRequest: true },
				resolve,
				reject,
			),
		);
		const tick = vi.fn();
		feed.subscribeBars(SYMBOL_INFO, RESOLUTION, tick, LISTENER_GUID, vi.fn());
		feed.unsubscribeBars(LISTENER_GUID);
		const expected = tickDuringFetch ? 109 : 105;
		expect(tick).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ time: 60000, close: expected }));
		expect(bars[0].close).toBe(expected);
	},
);
