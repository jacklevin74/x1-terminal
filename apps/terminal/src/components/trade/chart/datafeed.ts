import { t } from "@lingui/core/macro";
import type { AllMidsResponse, MetaResponse } from "@nktkas/hyperliquid";
import { onChartActivation } from "@/lib/chart/activation";
import { candleSnapshotToBar, filterAndSortBars } from "@/lib/chart/candle";
import { buildExecutionMarkers, type ExecutionFill } from "@/lib/chart/execution-markers";
import { type CandleInterval, RESOLUTIONS, resolutionToInterval } from "@/lib/chart/resolution";
import { withRetry } from "@/lib/chart/retry";
import { getCandleStore, streamKey } from "@/lib/chart/store";
import { coinFromSymbolName, inferPriceScaleFromMids, symbolFromCoin } from "@/lib/chart/symbol";
import { colorToHex, getChartColors } from "@/lib/chart/theme-colors";
import {
	getDexFromName,
	getDisplayInfoClient,
	getInfoClient,
	getMarketKindFromName,
	type MarketKind,
} from "@/lib/hyperliquid";
import type {
	Bar,
	DatafeedConfiguration,
	DatafeedErrorCallback,
	HistoryCallback,
	IBasicDataFeed,
	LibrarySymbolInfo,
	OnReadyCallback,
	PeriodParams,
	ResolutionString,
	ResolveCallback,
	ServerTimeCallback,
	SubscribeBarsCallback,
} from "@/types/charting_library";
import {
	ALL_MIDS_TTL_MS,
	CHART_DATAFEED_CONFIG,
	DEFAULT_PRICESCALE,
	EXCHANGE,
	SESSION_24X7,
	SUPPORTED_RESOLUTIONS,
	TIMEZONE,
} from "./constants";

let metaCache: { value: MetaResponse; fetchedAt: number } | undefined;
let metaPromise: Promise<MetaResponse> | undefined;

async function getMeta(): Promise<MetaResponse> {
	if (metaCache) return metaCache.value;
	if (metaPromise) return metaPromise;

	metaPromise = getInfoClient()
		.meta()
		.then((meta) => {
			metaCache = { value: meta, fetchedAt: Date.now() };
			return meta;
		})
		.finally(() => {
			metaPromise = undefined;
		});

	return metaPromise;
}

const allMidsCache = new Map<string, { value: AllMidsResponse; fetchedAt: number }>();
const allMidsPromise = new Map<string, Promise<AllMidsResponse>>();

async function getAllMids(dex?: string): Promise<AllMidsResponse> {
	const cacheKey = dex ?? "";
	const now = Date.now();
	const cached = allMidsCache.get(cacheKey);
	if (cached && now - cached.fetchedAt < ALL_MIDS_TTL_MS) return cached.value;

	const pending = allMidsPromise.get(cacheKey);
	if (pending) return pending;

	const request = getInfoClient()
		.allMids(dex ? { dex } : undefined)
		.then((mids) => {
			allMidsCache.set(cacheKey, { value: mids, fetchedAt: Date.now() });
			return mids;
		})
		.finally(() => {
			allMidsPromise.delete(cacheKey);
		});

	allMidsPromise.set(cacheKey, request);
	return request;
}

async function isKnownCoin(coin: string): Promise<boolean> {
	// Spot (@id) and HIP-3 builder (dex:coin) names are self-identifying; only perp needs a meta lookup.
	if (getMarketKindFromName(coin) !== "perp") return true;

	try {
		const meta = await getMeta();
		return meta.universe.some((asset) => asset.name === coin && !(asset.isDelisted ?? false));
	} catch {
		return true;
	}
}

async function getPerpSzDecimals(coin: string, kind: MarketKind): Promise<number | undefined> {
	if (kind !== "perp") return undefined;
	try {
		const meta = await getMeta();
		return meta.universe.find((asset) => asset.name === coin)?.szDecimals;
	} catch {
		return undefined;
	}
}

async function inferPriceScale(coin: string): Promise<number> {
	try {
		const kind = getMarketKindFromName(coin);
		const [mids, szDecimals] = await Promise.all([getAllMids(getDexFromName(coin)), getPerpSzDecimals(coin, kind)]);
		return inferPriceScaleFromMids(coin, mids, szDecimals, kind === "spot");
	} catch {
		return DEFAULT_PRICESCALE;
	}
}

function cacheKey(symbol: LibrarySymbolInfo, resolution: ResolutionString): string {
	return `${symbol.ticker ?? symbol.name}:${resolution as string}`;
}

function isSameBar(a: Bar | undefined, b: Bar | undefined): boolean {
	if (!a || !b) return false;
	return (
		a.time === b.time &&
		a.open === b.open &&
		a.high === b.high &&
		a.low === b.low &&
		a.close === b.close &&
		a.volume === b.volume
	);
}

// TradingView fixes native mark text at >=10px. A centered SVG label lets
// compact 12px badges use a 25% smaller letter without changing vendor code.
const executionLabelImages = new Map<string, string>();

function executionLabelImage(label: "B" | "S", fill: string): string {
	const key = `${label}:${fill}`;
	const cached = executionLabelImages.get(key);
	if (cached) return cached;
	const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 12 12"><text x="6" y="6" text-anchor="middle" dominant-baseline="central" font-family="Arial, sans-serif" font-size="7.5" font-weight="700" fill="${fill}">${label}</text></svg>`;
	const url = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
	executionLabelImages.set(key, url);
	return url;
}

const CANDLE_UNIT_MS: Record<string, number> = {
	m: 60_000,
	h: 3_600_000,
	d: 86_400_000,
	w: 7 * 86_400_000,
	M: 30 * 86_400_000,
};

const GAP_BAR_FACTOR = 1.5;

function candleIntervalMs(interval: CandleInterval): number {
	return Number.parseInt(interval, 10) * (CANDLE_UNIT_MS[interval.slice(-1)] ?? 0);
}

const configuration: DatafeedConfiguration = {
	exchanges: [{ value: EXCHANGE, name: EXCHANGE, desc: EXCHANGE }],
	supported_resolutions: SUPPORTED_RESOLUTIONS,
	supports_marks: true,
	supports_time: true,
	supports_timescale_marks: false,
};

export type HistoryStatus = "loading" | "ready" | "failed";

export function createDatafeed(
	getFills: () => readonly ExecutionFill[] = () => [],
	onHistoryStatus: (status: HistoryStatus) => void = () => {},
): IBasicDataFeed {
	const store = getCandleStore();
	const listenerToStream = new Map<string, string>();
	const refreshers = new Map<string, () => void>();
	let detachVisibility: (() => void) | undefined;

	function attachVisibility() {
		if (detachVisibility) return;
		detachVisibility = onChartActivation(() => {
			for (const refresh of refreshers.values()) refresh();
		});
	}

	function releaseResyncListener(listenerGuid: string) {
		refreshers.delete(listenerGuid);
		if (refreshers.size > 0) return;
		detachVisibility?.();
		detachVisibility = undefined;
	}

	return {
		getMarks: (info, from, to, callback, resolution) => {
			const interval = RESOLUTIONS[resolution];
			if (!interval) {
				callback([]);
				return;
			}
			const markers = buildExecutionMarkers(getFills(), coinFromSymbolName(info.ticker ?? info.name), interval.barMs);
			const colors = getChartColors();
			const buyColor = colorToHex(colors.green);
			const sellColor = colorToHex(colors.red);
			const labelColor = colorToHex(colors.page);
			callback(
				markers
					.filter((m) => m.time / 1000 >= from && m.time / 1000 <= to)
					.map((m) => {
						const color = m.label === "B" ? buyColor : sellColor;
						return {
							id: m.id,
							time: m.time / 1000,
							color: { background: color, border: color },
							label: m.label,
							text: `${m.label === "B" ? "Buy" : "Sell"} ${m.size} @ ${m.price}`,
							labelFontColor: labelColor,
							minSize: 12,
							borderWidth: 0,
							imageUrl: executionLabelImage(m.label, labelColor),
							showLabelWhenImageLoaded: false,
						};
					}),
			);
		},
		onReady: (callback: OnReadyCallback) => {
			setTimeout(() => callback(configuration), 0);
		},

		searchSymbols: () => {},

		resolveSymbol: (symbolName: string, onResolve: ResolveCallback, onError: DatafeedErrorCallback, extension) => {
			void extension;

			void (async () => {
				const coin = coinFromSymbolName(symbolName);
				const displayName = symbolFromCoin(coin);

				if (!(await withRetry(() => isKnownCoin(coin)))) {
					onHistoryStatus("failed");
					onError(t`Unknown symbol: ${symbolName}`);
					return;
				}

				const pricescale = await withRetry(() => inferPriceScale(coin));

				const symbolInfo: LibrarySymbolInfo = {
					name: displayName,
					ticker: coin,
					description: displayName,
					type: CHART_DATAFEED_CONFIG.SYMBOL_TYPE,
					session: SESSION_24X7,
					timezone: TIMEZONE,
					exchange: EXCHANGE,
					listed_exchange: EXCHANGE,
					format: CHART_DATAFEED_CONFIG.FORMAT,
					pricescale,
					minmov: CHART_DATAFEED_CONFIG.MIN_MOVEMENT,
					has_intraday: true,
					supported_resolutions: SUPPORTED_RESOLUTIONS,
					volume_precision: CHART_DATAFEED_CONFIG.VOLUME_PRECISION,
					data_status: CHART_DATAFEED_CONFIG.DATA_STATUS,
				};

				onResolve(symbolInfo);
			})().catch((error) => {
				onHistoryStatus("failed");
				onError(error instanceof Error ? error.message : String(error));
			});
		},

		getBars: (
			symbolInfo: LibrarySymbolInfo,
			resolution: ResolutionString,
			periodParams: PeriodParams,
			onResult: HistoryCallback,
			onError: DatafeedErrorCallback,
		) => {
			if (periodParams.firstDataRequest) onHistoryStatus("loading");
			void (async () => {
				const interval = resolutionToInterval(resolution);
				if (!interval) {
					onHistoryStatus("failed");
					onError(t`Unsupported resolution: ${String(resolution)}`);
					return;
				}

				const coin = coinFromSymbolName(symbolInfo.ticker ?? symbolInfo.name);
				const fromMs = Math.max(0, Math.floor(periodParams.from * 1000));
				const toMs = Math.max(0, Math.floor(periodParams.to * 1000));

				if (toMs <= fromMs) {
					onResult([], { noData: true });
					onHistoryStatus("ready");
					return;
				}

				const key = cacheKey(symbolInfo, resolution);
				const beforeRequest = store.getState().getLastBar(key);
				const candles = await withRetry(() =>
					getDisplayInfoClient().candleSnapshot({
						coin,
						interval,
						startTime: fromMs,
						endTime: toMs,
					}),
				);

				const bars = filterAndSortBars(candles.map(candleSnapshotToBar), fromMs, toMs);

				if (bars.length === 0) {
					onResult([], { noData: true });
					onHistoryStatus("ready");
					return;
				}

				const lastBar = bars[bars.length - 1];
				// Widening the viewport requests older history. Moving the live cursor
				// backwards here makes the next tick look like a gap.
				const current = store.getState().getLastBar(key);
				// An equal timestamp is a new snapshot of the same candle. Prefer a
				// cache update received during the fetch over the delayed snapshot.
				if (current && current.time === lastBar.time && current !== beforeRequest) {
					bars[bars.length - 1] = { ...current };
				} else if (!current || lastBar.time >= current.time) {
					store.getState().setLastBar(key, { ...lastBar });
				}

				onResult(bars, { noData: false });
				onHistoryStatus("ready");
			})().catch((error) => {
				if (periodParams.firstDataRequest) onHistoryStatus("failed");
				onError(error instanceof Error ? error.message : String(error));
			});
		},

		subscribeBars: (
			symbolInfo: LibrarySymbolInfo,
			resolution: ResolutionString,
			onTick: SubscribeBarsCallback,
			listenerGuid: string,
		) => {
			const interval = resolutionToInterval(resolution);
			if (!interval) return;

			const existingStreamKey = listenerToStream.get(listenerGuid);
			if (existingStreamKey) {
				store.getState().unsubscribe(existingStreamKey, listenerGuid);
			}

			const coin = coinFromSymbolName(symbolInfo.ticker ?? symbolInfo.name);
			const symbolCacheKey = cacheKey(symbolInfo, resolution);
			const key = streamKey(coin, interval);

			listenerToStream.set(listenerGuid, key);

			// TradingView accepts only the current candle and newer timestamps.
			// Hold live ticks during gap repair so older candles can be appended first.
			const barMs = candleIntervalMs(interval);
			let latest = store.getState().getLastBar(symbolCacheKey);
			const pending = new Map<number, Bar>();
			let refreshing = false;
			const active = () => refreshers.get(listenerGuid) === refresh;
			function publish(bar: Bar) {
				if (!active() || (latest && bar.time < latest.time) || isSameBar(latest, bar)) return;
				latest = bar;
				store.getState().setLastBar(symbolCacheKey, bar);
				onTick({ ...bar });
			}

			const refresh = async () => {
				if (!latest || refreshing || !active() || document.visibilityState === "hidden") return;
				const startTime = latest.time;
				const endTime = Date.now();
				if (endTime <= startTime) return;
				refreshing = true;
				try {
					const candles = await withRetry(() =>
						getDisplayInfoClient().candleSnapshot({ coin, interval, startTime, endTime }),
					);
					if (!active()) return;
					for (const bar of filterAndSortBars(candles.map(candleSnapshotToBar), startTime, endTime)) {
						if (!pending.has(bar.time)) pending.set(bar.time, bar);
					}
				} catch {
					// Keep the existing series visible and resume live updates after a failed fetch.
				} finally {
					refreshing = false;
					const ordered = [...pending.values()].sort((a, b) => a.time - b.time);
					pending.clear();
					if (active()) for (const bar of ordered) publish(bar);
				}
			};
			refreshers.set(listenerGuid, refresh);
			attachVisibility();
			if (latest) onTick({ ...latest });
			let subscribing = true;
			const wrappedOnTick = (bar: Bar) => {
				// A synchronous stream replay can predate the freshly loaded snapshot.
				if (subscribing && latest && bar.time <= latest.time) return;
				if (latest && document.visibilityState === "hidden") {
					pending.set(bar.time, bar);
					return;
				}
				if (!refreshing && latest && bar.time - latest.time > barMs * GAP_BAR_FACTOR) void refresh();
				if (refreshing) pending.set(bar.time, bar);
				else publish(bar);
			};
			store.getState().subscribe(key, coin, interval, listenerGuid, wrappedOnTick, refresh);
			subscribing = false;
		},

		unsubscribeBars: (listenerGuid: string) => {
			const key = listenerToStream.get(listenerGuid);
			if (key) {
				store.getState().unsubscribe(key, listenerGuid);
				listenerToStream.delete(listenerGuid);
			}
			releaseResyncListener(listenerGuid);
		},

		getServerTime: (callback: ServerTimeCallback) => {
			callback(Math.floor(Date.now() / 1000));
		},
	};
}
