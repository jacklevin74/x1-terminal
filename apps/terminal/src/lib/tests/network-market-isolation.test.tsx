// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, type ComponentProps, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type Network = "mainnet" | "testnet";
type Perp = { name: string; szDecimals: number; maxLeverage: number; marginTableId: number };

// Real numbering on 2027-01-01: SOL is 0 on testnet and 5 on mainnet, BTC is 3 on testnet and 0 on mainnet.
const COINS: Record<Network, string[]> = {
	mainnet: ["BTC", "ETH", "ATOM", "MATIC", "DYDX", "SOL"],
	testnet: ["SOL", "APT", "ATOM", "BTC", "ETH"],
};
const INDEX = { mainnet: { BTC: 0, SOL: 5 }, testnet: { BTC: 3, SOL: 0 } };
const PRICES: Record<string, string> = { BTC: "49000", SOL: "80", MATIC: "0.4" };

const mock = vi.hoisted(() => ({
	metas: {} as Record<string, () => Promise<unknown>>,
	spotMeta: (): Promise<unknown> => Promise.resolve({ universe: [], tokens: [] }),
	requests: [] as { method: string; params: unknown }[],
	metaCalls: { mainnet: 0, testnet: 0 },
	orders: [] as { network: string; asset: number }[],
	listeners: [] as { network: string; method: string; emit: (data: unknown) => void }[],
}));

function metas(network: Network) {
	const universe: Perp[] = COINS[network].map((name) => ({
		name,
		szDecimals: 2,
		maxLeverage: 10,
		marginTableId: 10,
	}));
	return [{ universe, marginTables: [], collateralToken: 0 }];
}
function ctxs(network: Network) {
	return COINS[network].map((name) => ({ markPx: PRICES[name] ?? "1", oraclePx: PRICES[name] ?? "1" }));
}

vi.mock("@hypeterminal/hl-react/clients", () => {
	const name = (isTestnet: boolean) => (isTestnet ? "testnet" : "mainnet");
	const info = (isTestnet: boolean) => ({
		allPerpMetas: () => {
			mock.metaCalls[name(isTestnet) as Network]++;
			return mock.metas[name(isTestnet)]();
		},
		spotMeta: () => mock.spotMeta(),
		perpDexs: async () => [null],
		metaAndAssetCtxs: async () => [metas(name(isTestnet) as Network)[0], ctxs(name(isTestnet) as Network)],
		spotMetaAndAssetCtxs: async () => [{ universe: [], tokens: [] }, []],
	});
	const subscription = (isTestnet: boolean) => {
		const on =
			(method: string) =>
			async (...args: unknown[]) => {
				mock.listeners.push({ network: name(isTestnet), method, emit: args.at(-1) as (data: unknown) => void });
				return { unsubscribe: async () => {}, failureSignal: new AbortController().signal };
			};
		return { allDexsAssetCtxs: on("allDexsAssetCtxs"), spotAssetCtxs: on("spotAssetCtxs") };
	};
	const trading = (isTestnet: boolean) => {
		const place = async ({ orders }: { orders: { a: number }[] }) => {
			mock.orders.push({ network: name(isTestnet), asset: orders[0].a });
			return { status: "ok", response: { data: { statuses: [{ resting: { oid: 1 } }] } } };
		};
		const record =
			(method: string, send: (params: never) => Promise<unknown> = async () => ({ status: "ok" })) =>
			async (params: unknown) => {
				mock.requests.push({ method, params });
				return send(params as never);
			};
		const cancel = async ({ cancels }: { cancels: unknown[] }) => ({
			status: "ok",
			response: { data: { statuses: cancels.map(() => "success") } },
		});
		return {
			order: record("order", place),
			cancel: record("cancel", cancel),
			modify: record("modify"),
			batchModify: record("batchModify"),
			twapOrder: record("twapOrder"),
		};
	};
	const clients = { info: [info(false), info(true)], sub: [subscription(false), subscription(true)] };
	return {
		createWsReconnectTrigger: () => () => {},
		getHttpTransport: () => ({}),
		getWsTransport: () => ({}),
		getInfoClient: (isTestnet: boolean) => clients.info[Number(isTestnet)],
		getDisplayInfoClient: (isTestnet: boolean) => clients.info[Number(isTestnet)],
		getSubscriptionClient: (isTestnet: boolean) => clients.sub[Number(isTestnet)],
		getTradingClient: (_signer: unknown, isTestnet: boolean) => trading(isTestnet),
		createExchangeClient: () => null,
		initializeClients: () => {},
	};
});
vi.mock("../../../../../packages/hl-react/src/signing/use-agent-wallet", () => ({
	useAgentWallet: () => ({ signer: { address: "0x1" }, isReady: true }),
}));
const lingui = vi.hoisted(() => ({
	t: (strings: TemplateStringsArray, ...values: unknown[]) => String.raw({ raw: strings }, ...values),
}));
vi.mock("@lingui/core/macro", () => lingui);
vi.mock("@lingui/react/macro", () => ({
	useLingui: () => lingui,
	Trans: ({ children }: { children: ReactNode }) => children,
}));
vi.mock("wagmi", () => ({
	WagmiProvider: ({ children }: { children: ReactNode }) => children,
	useConnection: () => ({}),
	useWalletClient: () => ({}),
}));
vi.mock("@wagmi/core", () => ({ connect: vi.fn(), reconnect: vi.fn() }));
vi.mock("@/config/wagmi", () => ({ config: { connectors: [] }, DEMO_ADDRESS: undefined }));
vi.mock("@/components/trade/components/jurisdiction-gate", () => ({
	JurisdictionGate: ({ children }: { children: ReactNode }) => children,
}));
vi.mock("@/components/trade/components/trading-action-button", () => ({
	TradingActionButton: ({ onClick, disabled, children }: ComponentProps<"button">) => (
		<button type="button" onClick={onClick} disabled={disabled}>
			{children}
		</button>
	),
}));
vi.mock("@/hooks/use-trading-account", () => ({ useTradingAccount: () => ({}) }));
vi.mock("@/providers/exchange-scope", () => ({ useExchangeScope: () => ({ scope: "all" }) }));

/** Holds every market list request for a network until the returned function is called. */
function holdMarketList(network: Network) {
	const waiting: (() => void)[] = [];
	mock.metas[network] = () =>
		new Promise((resolve) => {
			waiting.push(() => resolve(metas(network)));
		});
	return () => {
		for (const resolve of waiting.splice(0)) resolve();
	};
}

const limitOrder = (a: number) => ({
	a,
	b: true,
	p: "1",
	s: "1",
	r: false,
	t: { limit: { tif: "Gtc" as const } },
});
const outcome = (request: Promise<unknown>) =>
	request.then(
		() => "sent",
		(error: Error) => error.message,
	);
async function click(text: string) {
	const button = [...document.querySelectorAll("button")].find((el) => el.textContent === text);
	if (!button) throw new Error(`No ${text} button`);
	await act(async () => button.click());
}

const roots: Root[] = [];
const settle = (ms = 0) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));

/** Loads the app from scratch, as a page load does: new modules and memory, same browser storage. */
async function loadPage() {
	vi.resetModules();
	const { RootProvider, getRootProviderContext } = await import("@/providers/root");
	const { useMarkets } = await import("@/lib/hyperliquid/markets");
	const { MarketsInfoProvider, useMarketsInfoContext } = await import("@/lib/hyperliquid/hooks/MarketsInfoProvider");
	const { useSubmitPlan } = await import("@/hooks/trade/use-submit-plan");
	const { buildOrderPlan } = await import("@/domain/trade/order-intent");
	const { useExchange } = await import("@/lib/hyperliquid");
	const { PositionTpSlModal } = await import("@/components/trade/positions/position-tpsl-modal");
	const { useGlobalSettingsActions } = await import("@/stores/use-global-settings-store");

	let current!: {
		markets: ReturnType<typeof useMarkets>;
		prices: ReturnType<typeof useMarketsInfoContext>;
		submitPlan: ReturnType<typeof useSubmitPlan>["submitPlan"];
		twap: ReturnType<typeof useExchange<"twapOrder">>["mutateAsync"];
		modify: ReturnType<typeof useExchange<"modify">>["mutateAsync"];
		batchModify: ReturnType<typeof useExchange<"batchModify">>["mutateAsync"];
		setNetwork: (network: Network) => void;
	};
	function Probe() {
		current = {
			markets: useMarkets(),
			prices: useMarketsInfoContext(),
			submitPlan: useSubmitPlan().submitPlan,
			twap: useExchange("twapOrder").mutateAsync,
			modify: useExchange("modify").mutateAsync,
			batchModify: useExchange("batchModify").mutateAsync,
			setNetwork: useGlobalSettingsActions().setNetwork,
		};
		return null;
	}
	const root = createRoot(document.createElement("div"));
	roots.push(root);
	const { queryClient } = getRootProviderContext();
	const render = (children?: ReactNode) =>
		act(async () =>
			root.render(
				<RootProvider queryClient={queryClient}>
					<MarketsInfoProvider>
						<Probe />
						{children}
					</MarketsInfoProvider>
				</RootProvider>,
			),
		);
	await render();
	await settle(10);

	async function sendAsset(assetId: number) {
		const plan = buildOrderPlan({
			kind: "marketClose",
			assetId,
			size: 1,
			szDecimals: 2,
			isLong: true,
			markPx: 80,
			slippageBps: 50,
		});
		let result: Awaited<ReturnType<typeof current.submitPlan>> | undefined;
		await act(async () => {
			result = await current.submitPlan(plan);
			await vi.advanceTimersByTimeAsync(0);
		});
		return result;
	}
	return {
		asset: (coin: string) => current.markets.getAssetId(coin),
		price: (coin: string) => (current.prices.getMarketInfo(coin) as { markPx?: string } | undefined)?.markPx,
		sendAsset,
		sendTwap: (asset = 0) => outcome(current.twap({ twap: { a: asset, b: true, s: "1", r: false, m: 30, t: false } })),
		sendModify: (asset: number) => outcome(current.modify({ oid: 1, order: limitOrder(asset) })),
		sendBatchModify: (assets: number[]) =>
			outcome(current.batchModify({ modifies: assets.map((a, i) => ({ oid: i + 1, order: limitOrder(a) })) })),
		sendOrders: (assets: number[]) => current.submitPlan({ orders: assets.map(limitOrder), grouping: "na" }),
		async closeNow(info: unknown) {
			const { closeNow } = await import("@/lib/auto-trader/close-now");
			return closeNow({
				info: info as Parameters<typeof closeNow>[0]["info"],
				master: "0x1",
				check: () => {},
				submit: current.submitPlan,
			});
		},
		/** Opens TP/SL for a SOL long that has a stop at 70, moves the stop to 75 and confirms. */
		async replaceStop(assetId: number) {
			const onOpenChange = vi.fn();
			await render(
				<PositionTpSlModal
					open
					onOpenChange={onOpenChange}
					position={{
						coin: "SOL",
						assetId,
						isLong: true,
						size: 1,
						entryPx: 80,
						markPx: 80,
						unrealizedPnl: 0,
						roe: 0,
						szDecimals: 2,
						existingSlPrice: 70,
						existingSlOrderId: 9,
					}}
				/>,
			);
			await settle(10);
			await click("Edit");
			const input = [...document.querySelectorAll("input")].find((el) => el.value === "70");
			if (!input) throw new Error("No stop price input");
			await act(async () => {
				Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(input, "75");
				input.dispatchEvent(new Event("input", { bubbles: true }));
			});
			await click("Confirm");
			await settle(10);
			return { onOpenChange, alert: document.querySelector("[role=alert]")?.textContent };
		},
		async order(coin: string) {
			mock.orders = [];
			const assetId = current.markets.getAssetId(coin);
			if (assetId === undefined) throw new Error(`No market for ${coin}`);
			const result = await sendAsset(assetId);
			expect(result?.ok).toBe(true);
			return mock.orders[0];
		},
		switchTo: (network: Network) => act(async () => current.setNetwork(network)),
		close: () => act(async () => root.unmount()),
	};
}

async function expectNetwork(page: Awaited<ReturnType<typeof loadPage>>, network: Network) {
	expect(await page.order("BTC")).toEqual({ network, asset: INDEX[network].BTC });
	expect(await page.order("SOL")).toEqual({ network, asset: INDEX[network].SOL });
	expect(page.price("BTC")).toBe(PRICES.BTC);
	expect(page.price("SOL")).toBe(PRICES.SOL);
}

beforeEach(() => {
	vi.useFakeTimers();
	// jsdom does not implement reload and reports it through console.error.
	vi.spyOn(console, "error").mockImplementation(() => {});
	localStorage.clear();
	mock.metas = { mainnet: async () => metas("mainnet"), testnet: async () => metas("testnet") };
	mock.metaCalls = { mainnet: 0, testnet: 0 };
	mock.spotMeta = async () => ({ universe: [], tokens: [] });
	mock.orders = [];
	mock.requests = [];
	mock.listeners = [];
});
afterEach(async () => {
	for (const root of roots.splice(0)) await act(async () => root.unmount());
	vi.useRealTimers();
	vi.restoreAllMocks();
	vi.unstubAllEnvs();
});

describe.each([
	["testnet", "mainnet"],
	["mainnet", "testnet"],
] as [Network, Network][])("switching from %s to %s", (from, to) => {
	beforeEach(() => vi.stubEnv("VITE_HYPERLIQUID_TESTNET", String(from === "testnet")));

	it("sends BTC and SOL with the selected network's asset index, also after another reload", async () => {
		let page = await loadPage();
		await expectNetwork(page, from);
		// Live prices and the market list are saved to storage.
		const feed = mock.listeners.find((l) => l.network === from && l.method === "allDexsAssetCtxs");
		await act(async () => feed?.emit({ ctxs: [["", ctxs(from)]] }));
		await settle(6000);

		await page.switchTo(to);
		await page.close();
		page = await loadPage();
		await expectNetwork(page, to);
		await settle(1500);
		await page.close();

		page = await loadPage();
		await expectNetwork(page, to);
		// The second load uses this network's own cache.
		expect(mock.metaCalls[to]).toBe(1);
	});

	it("blocks orders between the switch and the reload", async () => {
		const page = await loadPage();
		await page.switchTo(to);
		mock.orders = [];
		const result = await page.sendAsset(INDEX[from].SOL);
		expect(result).toMatchObject({ ok: false, error: expect.stringContaining("network") });
		expect(mock.orders).toEqual([]);
	});

	it("blocks orders until the selected network's market list has loaded", async () => {
		let page = await loadPage();
		await settle(1500);
		await page.switchTo(to);
		await page.close();

		const respond = holdMarketList(to);
		page = await loadPage();
		expect(page.asset("SOL")).toBeUndefined();
		mock.orders = [];
		expect(await page.sendAsset(INDEX[from].SOL)).toMatchObject({ ok: false });
		expect(await page.sendTwap()).toContain("market list");
		expect(mock.orders).toEqual([]);

		respond();
		await settle(10);
		await expectNetwork(page, to);
	});

	it("ignores a slow response that reaches the old page after the switch", async () => {
		const respond = holdMarketList(from);
		const oldPage = await loadPage();
		await oldPage.switchTo(to);
		let page = await loadPage();
		// The old page saves its late list after the new page has saved its own.
		await settle(1500);
		respond();
		await settle(3000);
		await expectNetwork(page, to);
		await page.close();
		await oldPage.close();
		page = await loadPage();
		await expectNetwork(page, to);
	});
});

it("ignores and clears caches saved before entries named their network", async () => {
	vi.stubEnv("VITE_HYPERLIQUID_TESTNET", "false");
	const now = Date.now();
	const query = (method: string, data: unknown) => ({
		queryKey: ["persisted", "hl", "info", method, {}],
		queryHash: JSON.stringify(["persisted", "hl", "info", method, {}]),
		state: { data, dataUpdatedAt: now, status: "success", fetchStatus: "idle", dataUpdateCount: 1 },
	});
	localStorage.setItem(
		"hl-rq-cache-v1",
		JSON.stringify({
			buster: "v1",
			timestamp: now,
			clientState: {
				mutations: [],
				queries: [
					query("allPerpMetas", metas("testnet")),
					query("spotMeta", { universe: [], tokens: [] }),
					query("perpDexs", [null]),
				],
			},
		}),
	);
	localStorage.setItem("hl-mkt-stats-v1", JSON.stringify({ allDexsCtxs: [["", ctxs("testnet")]], savedAt: now }));
	localStorage.setItem("hl-last-mark-v1", JSON.stringify({ SOL: { markPx: "49233", savedAt: now } }));

	const page = await loadPage();
	await expectNetwork(page, "mainnet");
	await settle(1500);
	for (const key of ["hl-rq-cache-v1", "hl-mkt-stats-v1", "hl-last-mark-v1"])
		expect(localStorage.getItem(key)).toBeNull();
});

it("keeps saved last prices separate for each network", async () => {
	vi.stubEnv("VITE_HYPERLIQUID_TESTNET", "true");
	vi.resetModules();
	(await import("@/lib/last-mark-cache")).saveLastMark("SOL", "12");
	vi.stubEnv("VITE_HYPERLIQUID_TESTNET", "false");
	vi.resetModules();
	expect((await import("@/lib/last-mark-cache")).loadLastMark("SOL")).toBeNull();
});

it("keeps in-memory lists and live messages separate when the provider changes network", async () => {
	vi.resetModules();
	const { HyperliquidProvider, useSubscription } = await import("@hypeterminal/hl-react");
	const { MarketsProvider, useMarkets } = await import("@/lib/hyperliquid/markets");
	const respond = holdMarketList("testnet");
	let markets!: ReturnType<typeof useMarkets>;
	let feed: unknown;
	function Probe() {
		markets = useMarkets();
		feed = useSubscription("allDexsAssetCtxs", undefined, { throttleMs: 0 }).data;
		return null;
	}
	const client = new QueryClient();
	const root = createRoot(document.createElement("div"));
	roots.push(root);
	const render = (env: "Mainnet" | "Testnet") =>
		act(async () => {
			root.render(
				<QueryClientProvider client={client}>
					<HyperliquidProvider env={env} userAddress={undefined} builderConfig={{ b: "0x1", f: 1 }}>
						<MarketsProvider>
							<Probe />
						</MarketsProvider>
					</HyperliquidProvider>
				</QueryClientProvider>,
			);
			await vi.advanceTimersByTimeAsync(10);
		});
	await render("Testnet");
	const late = mock.listeners.find((l) => l.network === "testnet");
	await act(async () => late?.emit("testnet message"));
	expect(feed).toBe("testnet message");

	await render("Mainnet");
	expect(feed).toBeUndefined();
	await act(async () => late?.emit("late testnet message"));
	respond();
	await settle(10);
	expect(feed).toBeUndefined();
	expect([markets.getAssetId("BTC"), markets.getAssetId("SOL")]).toEqual([0, 5]);

	await render("Testnet");
	respond();
	await settle(10);
	expect([markets.getAssetId("BTC"), markets.getAssetId("SOL")]).toEqual([3, 0]);
});

describe("market lists each order needs", () => {
	const SPOT = 10107;
	const BUILDER = 110000;
	const sentMethods = () => mock.requests.map((request) => request.method);

	beforeEach(() => {
		vi.stubEnv("VITE_HYPERLIQUID_TESTNET", "false");
		mock.metas.mainnet = async () => [...metas("mainnet"), ...metas("testnet")];
	});

	describe.each([
		["missing", () => new Promise(() => {})],
		["failed", () => Promise.reject(new Error("spotMeta is down"))],
	] as [string, () => Promise<unknown>][])("when spot metadata is %s", (_, spotMeta) => {
		beforeEach(() => {
			mock.spotMeta = spotMeta;
		});

		it("sends perpetual and builder closes, edits and TWAPs", async () => {
			const page = await loadPage();
			await settle(10_000);
			expect(await page.sendAsset(5)).toMatchObject({ ok: true });
			expect(await page.sendAsset(BUILDER)).toMatchObject({ ok: true });
			expect(mock.orders.map((order) => order.asset)).toEqual([5, BUILDER]);
			expect(await page.sendModify(5)).toBe("sent");
			expect(await page.sendBatchModify([5, BUILDER])).toBe("sent");
			expect(await page.sendTwap(5)).toBe("sent");
		});

		it("closes Auto Trader positions", async () => {
			const page = await loadPage();
			await settle(10_000);
			const position = { type: "oneWay", position: { coin: "SOL", szi: "1" } };
			const clearinghouseState = vi
				.fn()
				.mockResolvedValueOnce({ assetPositions: [position] })
				.mockResolvedValue({ assetPositions: [] });
			const info = {
				perpDexs: async () => [null],
				clearinghouseState,
				meta: async () => metas("mainnet")[0],
				allMids: async () => ({ SOL: "80" }),
			};
			expect(await page.closeNow(info)).toBe(1);
			expect(mock.orders).toEqual([{ network: "mainnet", asset: 5 }]);
		});

		it("replaces a stop", async () => {
			const page = await loadPage();
			await settle(10_000);
			const { onOpenChange, alert } = await page.replaceStop(5);
			expect(alert).toBeUndefined();
			expect(mock.requests).toMatchObject([
				{ method: "cancel", params: { cancels: [{ a: 5, o: 9 }] } },
				{ method: "order", params: { orders: [{ a: 5 }], grouping: "positionTpsl" } },
			]);
			expect(onOpenChange).toHaveBeenCalledWith(false);
		});

		it("blocks spot orders and every batch that has one", async () => {
			const page = await loadPage();
			await settle(10_000);
			const blocked = expect.stringContaining("market list");
			expect(await page.sendOrders([SPOT])).toEqual({ ok: false, error: blocked });
			expect(await page.sendOrders([5, SPOT])).toEqual({ ok: false, error: blocked });
			expect(await page.sendModify(SPOT)).toEqual(blocked);
			expect(await page.sendBatchModify([5, SPOT])).toEqual(blocked);
			expect(await page.sendTwap(SPOT)).toEqual(blocked);
			expect(mock.requests).toEqual([]);
		});
	});

	it("blocks perpetual orders but not spot orders without perpetual metadata", async () => {
		holdMarketList("mainnet");
		mock.spotMeta = async () => ({ universe: [{ name: "@107", index: 107, tokens: [1, 0] }], tokens: [] });
		const page = await loadPage();
		for (const asset of [5, BUILDER]) {
			expect(await page.sendOrders([asset])).toMatchObject({ ok: false });
			expect(await page.sendModify(asset)).toContain("market list");
			expect(await page.sendBatchModify([SPOT, asset])).toContain("market list");
			expect(await page.sendTwap(asset)).toContain("market list");
		}
		expect(mock.requests).toEqual([]);
		expect(await page.sendBatchModify([SPOT])).toBe("sent");
	});

	it("keeps the old stop when the replacement is blocked by missing perpetual metadata", async () => {
		holdMarketList("mainnet");
		const page = await loadPage();
		const { onOpenChange, alert } = await page.replaceStop(5);
		expect(alert).toContain("market list");
		expect(mock.requests).toEqual([]);
		expect(onOpenChange).not.toHaveBeenCalled();
	});

	it("keeps the old stop and blocks every order method after a network switch", async () => {
		const page = await loadPage();
		await page.switchTo("testnet");
		const { alert } = await page.replaceStop(5);
		expect(alert).toContain("network changed");
		expect(await page.sendModify(5)).toContain("network changed");
		expect(await page.sendBatchModify([5])).toContain("network changed");
		expect(await page.sendTwap(5)).toContain("network changed");
		expect(sentMethods()).toEqual([]);
	});
});
