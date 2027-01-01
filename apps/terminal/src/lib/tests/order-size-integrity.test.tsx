// @vitest-environment jsdom
import type { InfoClient } from "@nktkas/hyperliquid";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { LiveOrderTicket } from "@/components/trade/tradebox/live-order-ticket";
import { getSizeForPercent, getSizeValueForModeToggle } from "@/domain/trade/order/size";
import { buildOrderPlan, type OrderIntent } from "@/domain/trade/order-intent";
import { formatPriceForOrder } from "@/domain/trade/orders";
import { type OrderSubmitInput, useOrderSubmit } from "@/hooks/trade/use-order-submit";
import { closeNow } from "@/lib/auto-trader/close-now";
import { buildOrderAmendment } from "@/lib/trade/amend-order";
import type { OpenOrder } from "@/lib/trade/open-orders";

const mock = vi.hoisted(() => ({ order: vi.fn(), twapOrder: vi.fn(), modify: vi.fn() }));
vi.mock("@hypeterminal/hl-react", () => ({
	useOrderbookSubscription: () => ({
		data: { time: Date.now(), levels: [[{ px: "0.0999" }], [{ px: "0.1001" }]] },
	}),
}));
vi.mock("@/lib/hyperliquid", () => ({
	useExchange: (method: "order" | "twapOrder" | "modify") => ({ mutateAsync: mock[method], isPending: false }),
	useSubscription: () => ({ data: { orders: [] } }),
}));
vi.mock("@lingui/react/macro", () => ({ useLingui: () => ({ t: String.raw }) }));
vi.mock("@lingui/core/macro", () => ({ t: (str: TemplateStringsArray) => str[0] }));

// [size, size decimals, size the exchange must receive]
const SIZES: [number, number, string][] = [
	[1, 0, "1"],
	[10, 0, "10"],
	[100, 0, "100"],
	[250, 0, "250"],
	[1200, 0, "1200"],
	[1_000_000, 0, "1000000"],
	[0.1, 2, "0.1"],
	[1.5, 2, "1.5"],
	[250, 2, "250"],
	[100.5, 1, "100.5"],
];

const entry = {
	kind: "entry" as const,
	assetId: 12,
	side: "buy" as const,
	markPx: 0.1,
	price: 0.1,
	slippageBps: 50,
	reduceOnly: false,
	tif: "Gtc" as const,
	limitPriceInput: "0.1",
	triggerPriceInput: "0.09",
	scaleStartPriceInput: "0.09",
	scaleEndPriceInput: "0.1",
	scaleLevelsNum: 2,
	tpSlEnabled: true,
	canUseTpSl: true,
	tpPriceNum: 0.12,
	slPriceNum: 0.08,
};

function sizes(intent: OrderIntent) {
	return buildOrderPlan(intent).orders.map((order) => order.s);
}

beforeEach(() => {
	vi.clearAllMocks();
	const ok = { status: "ok", response: { data: { statuses: ["waitingForTrigger"] } } };
	mock.order.mockResolvedValue(ok);
	mock.twapOrder.mockResolvedValue({ status: "ok", response: { data: { status: { running: { twapId: 1 } } } } });
});

describe.each(SIZES)("size %s with %s size decimals", (size, szDecimals, expected) => {
	it("reaches every planned order type unchanged", () => {
		const base = { assetId: 12, size, szDecimals, isLong: true, markPx: 0.1, slippageBps: 50 };
		const withTpSl = { canUseTpSl: true, sizeValue: size, szDecimals };
		expect(sizes({ ...entry, ...withTpSl, orderType: "market" })).toEqual([expected, expected, expected]);
		expect(sizes({ ...entry, ...withTpSl, orderType: "limit" })).toEqual([expected, expected, expected]);
		for (const orderType of ["stopMarket", "stopLimit", "takeProfitMarket", "takeProfitLimit"] as const)
			expect(sizes({ ...entry, ...withTpSl, canUseTpSl: false, orderType })).toEqual([expected]);
		expect(sizes({ ...entry, canUseTpSl: false, sizeValue: size * 2, szDecimals, orderType: "scale" })).toEqual([
			expected,
			expected,
		]);
		expect(sizes({ ...base, kind: "marketClose" })).toEqual([expected]);
		expect(sizes({ ...base, kind: "limitClose", price: 0.1 })).toEqual([expected]);
		expect(sizes({ ...base, kind: "reverse" })).toEqual([String(size * 2)]);
		expect(sizes({ ...base, kind: "swap", isBuy: true, sizeValue: size })).toEqual([expected]);
	});

	it("reaches a TWAP order unchanged", async () => {
		let submit: ReturnType<typeof useOrderSubmit>["handleSubmit"] | undefined;
		function Probe() {
			submit = useOrderSubmit().handleSubmit;
			return null;
		}
		const root = createRoot(document.createElement("div"));
		await act(async () => root.render(<Probe />));
		await act(async () => {
			await submit?.({
				...entry,
				market: { assetId: 12, szDecimals },
				baseToken: "DOGE",
				orderType: "twap",
				sizeValue: size,
				twapMinutesNum: 30,
				twapRandomize: false,
				twapOrder: true,
				scaleOrder: false,
				triggerOrder: false,
			} satisfies OrderSubmitInput);
		});
		expect(mock.twapOrder.mock.calls[0][0].twap.s).toBe(expected);
		await act(async () => root.unmount());
	});

	it.each(["chase", "trailingStop"] as const)("reaches a %s order unchanged", async (mode) => {
		const div = document.createElement("div");
		const root = createRoot(div);
		await act(async () =>
			root.render(
				<LiveOrderTicket
					mode={mode}
					coin="DOGE"
					asset={12}
					szDecimals={szDecimals}
					spot={false}
					owner="0x123"
					buy={false}
					mark={0.1}
					size={size}
					reduceOnly={false}
					button={{ variant: "sell", disabled: false, text: "Sell", action: vi.fn() }}
				/>,
			),
		);
		const input = div.querySelector("input");
		if (!input) throw new Error("No order input");
		act(() => {
			Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(input, "0.01");
			input.dispatchEvent(new Event("input", { bubbles: true }));
		});
		await act(async () => div.querySelector("button")?.click());
		expect(mock.order.mock.calls[0][0].orders[0].s).toBe(expected);
		await act(async () => root.unmount());
	});

	it("reaches an amended order and the Auto Trader close unchanged", async () => {
		const order = {
			oid: 1,
			coin: "DOGE",
			side: "B",
			orderType: "Limit",
			tif: "Gtc",
			limitPx: "200",
			sz: "1",
			isTrigger: false,
			isPositionTpsl: false,
			reduceOnly: false,
			children: [],
		} as unknown as OpenOrder;
		expect(
			buildOrderAmendment(order, { assetId: 12, szDecimals, input: String(size), mode: "amount" }).params.order.s,
		).toBe(expected);

		let closed = false;
		const info = {
			perpDexs: async () => [null],
			meta: async () => ({ universe: [{ name: "DOGE", szDecimals }] }),
			allMids: async () => ({ DOGE: "0.1" }),
			clearinghouseState: async () => ({
				assetPositions: closed ? [] : [{ position: { coin: "DOGE", szi: String(size) } }],
			}),
		} as unknown as InfoClient;
		const submit = vi.fn(async () => {
			closed = true;
			return { ok: true as const, outcome: "filled" as const };
		});
		await closeNow({ info, master: `0x${"ab".repeat(20)}`, check: () => {}, submit: submit as never });
		const [[plan]] = submit.mock.calls as unknown as [[{ orders: { s: string }[] }]];
		expect(plan.orders[0].s).toBe(expected);
	});

	it("survives the size slider and the unit toggle", () => {
		const slider = {
			pct: 100,
			isSpotMarket: false,
			side: "buy" as const,
			sizeMode: "base" as const,
			price: 0.1,
			maxSize: size,
			spotBalance: {} as never,
			szDecimals,
		};
		expect(getSizeForPercent(slider)).toBe(expected);
		expect(getSizeValueForModeToggle({ sizeValue: size, sizeMode: "quote", price: 0.1, szDecimals })).toBe(expected);
	});
});

it("keeps trailing zeros on whole-number prices", () => {
	expect([1, 10, 100, 250, 1200, 97_000, 1_000_000].map(formatPriceForOrder)).toEqual([
		"1",
		"10",
		"100",
		"250",
		"1200",
		"97000",
		"1000000",
	]);
});
