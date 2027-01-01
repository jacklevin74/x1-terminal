// @vitest-environment jsdom
import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { TpSlPositionData } from "@/components/trade/positions/position-dialog-types";
import { PositionTpSlModal } from "@/components/trade/positions/position-tpsl-modal";
import { TradeFormTpSl } from "@/components/trade/tradebox/trade-form-tp-sl";
import { type PerpOrderContext, validatePerpOrder } from "@/lib/errors/stacks/perp-order";
import { toNumber } from "@/lib/trade/numbers";
import { isInvalidLegEntry } from "@/lib/trade/tpsl";
import {
	useOrderEntryActions,
	useSlInvalidAmount,
	useSlPrice,
	useTpInvalidAmount,
	useTpPrice,
} from "@/stores/use-order-entry-store";

const mock = vi.hoisted(() => ({ cancel: vi.fn(), submitPlan: vi.fn(), close: vi.fn() }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/lib/hyperliquid", () => ({ useExchange: () => ({ mutateAsync: mock.cancel, isPending: false }) }));
vi.mock("@/hooks/trade/use-submit-plan", () => ({
	useSubmitPlan: () => ({ submitPlan: mock.submitPlan, isSubmitting: false }),
}));
vi.mock("@/components/trade/components/asset-display", () => ({ AssetDisplay: () => null }));
vi.mock("@/components/trade/components/trading-action-button", () => ({
	TradingActionButton: ({ children, onClick, disabled }: Record<string, never>) => (
		<button type="button" onClick={onClick} disabled={disabled}>
			{children}
		</button>
	),
}));
vi.mock("@hypeterminal/ui", async () => (await import("./harness/ui-mock")).createUiMock());
vi.mock("@lingui/core/macro", () => ({ t: String.raw }));
vi.mock("@lingui/react/macro", () => ({ useLingui: () => ({ t: String.raw }) }));

const longPosition: TpSlPositionData = {
	coin: "BTC",
	assetId: 0,
	isLong: true,
	size: 2,
	entryPx: 100,
	markPx: 100,
	unrealizedPnl: 0,
	roe: 0,
	szDecimals: 2,
	existingSlPrice: 90,
	existingSlOrderId: 7,
};

let root: ReturnType<typeof createRoot>;
let node: HTMLDivElement;

async function render(ui: ReactNode) {
	await act(async () => root.render(ui));
}

function field(label: string) {
	const match = [...node.querySelectorAll("label")].find((l) => l.textContent === label);
	const input = match && node.querySelector<HTMLInputElement>(`[id="${match.htmlFor}"]`);
	if (!input) throw new Error(`No field ${label}`);
	return input;
}

async function type(label: string, value: string) {
	const input = field(label);
	await act(async () => {
		Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(input, value);
		input.dispatchEvent(new Event("input", { bubbles: true }));
	});
	await act(async () => {
		input.dispatchEvent(new FocusEvent("focusout", { bubbles: true }));
	});
}

function button(name: string) {
	const match = [...node.querySelectorAll("button")].find(
		(b) => b.textContent === name || b.getAttribute("aria-label") === name,
	);
	if (!match) throw new Error(`No button ${name}`);
	return match;
}

async function click(name: string) {
	await act(async () => button(name).click());
}

beforeEach(() => {
	const ok = { status: "ok", response: { data: { statuses: ["success"] } } };
	mock.cancel.mockResolvedValue(ok);
	mock.submitPlan.mockResolvedValue({ ok: true });
	node = document.createElement("div");
	document.body.append(node);
	root = createRoot(node);
});

afterEach(async () => {
	await act(async () => root.unmount());
	node.remove();
	vi.clearAllMocks();
});

describe("position TP/SL modal", () => {
	async function openEditor(position = longPosition) {
		await render(<PositionTpSlModal open onOpenChange={mock.close} position={position} />);
		await click("Edit");
	}

	it.each([
		["percent", "100"],
		["percent", "150"],
		["percent", "0"],
		["usd", "200"],
		["usd", "250"],
		["usd", "0"],
	])("keeps the existing stop when the %s loss is %s", async (unit, amount) => {
		await openEditor();
		if (unit === "usd") await act(async () => field("Loss").parentElement?.querySelector("button")?.click());
		await type("Loss", amount);
		expect(field("Loss").value).toBe(amount);
		expect(field("SL Price").value).toBe("90");
		expect(node.textContent).toContain("Enter a valid SL");
		expect(button("Confirm").disabled).toBe(true);
		await click("Confirm");
		expect(mock.cancel).not.toHaveBeenCalled();
		expect(mock.submitPlan).not.toHaveBeenCalled();
	});

	it("blocks an impossible gain on a short", async () => {
		await openEditor({ ...longPosition, isLong: false, existingSlPrice: 110 });
		await type("Gain", "100");
		expect(node.textContent).toContain("Enter a valid TP");
		expect(button("Confirm").disabled).toBe(true);
	});

	it("re-reads an impossible percent as dollars when the unit is switched", async () => {
		await openEditor();
		await type("Loss", "150");
		await act(async () => field("Loss").parentElement?.querySelector("button")?.click());
		expect(field("SL Price").value).toBe("25.0000");
		expect(button("Confirm").disabled).toBe(false);
	});

	it("replaces the stop once the amount is valid again", async () => {
		await openEditor();
		await type("Loss", "150");
		await type("Loss", "5");
		expect(node.textContent).not.toContain("Enter a valid SL");
		await click("Confirm");
		expect(mock.cancel).toHaveBeenCalledWith({ cancels: [{ a: 0, o: 7 }] });
		expect(mock.submitPlan.mock.calls[0][0].orders).toMatchObject([
			{ t: { trigger: { tpsl: "sl", triggerPx: "95" } } },
		]);
	});

	it.each(["Loss", "SL Price"])("removes the stop when %s is cleared", async (label) => {
		await openEditor();
		await type("Loss", "150");
		await type(label, "");
		expect(field("SL Price").value).toBe("");
		await click("Confirm");
		expect(mock.cancel).toHaveBeenCalledWith({ cancels: [{ a: 0, o: 7 }] });
		expect(mock.submitPlan).not.toHaveBeenCalled();
	});
});

describe("order ticket", () => {
	let actions: ReturnType<typeof useOrderEntryActions>;
	let side: "buy" | "sell" = "buy";

	function Ticket() {
		actions = useOrderEntryActions();
		const tpPrice = useTpPrice();
		const slPrice = useSlPrice();
		const { canSubmit, errors } = validatePerpOrder({
			isConnected: true,
			isReadyToTrade: true,
			availableBalance: 1000,
			hasMarket: true,
			hasAssetIndex: true,
			orderType: "market",
			markPx: 100,
			price: 100,
			sizeValue: 2,
			orderValue: 200,
			maxSize: 10,
			side,
			tpSlEnabled: true,
			canUseTpSl: true,
			tpPriceNum: toNumber(tpPrice),
			slPriceNum: toNumber(slPrice),
			tpInvalid: isInvalidLegEntry(tpPrice, useTpInvalidAmount()),
			slInvalid: isInvalidLegEntry(slPrice, useSlInvalidAmount()),
		} as PerpOrderContext);
		return (
			<>
				<TradeFormTpSl referencePrice={100} size={2} szDecimals={2} disabled={false} />
				<output>{canSubmit ? "ready" : errors[0].message}</output>
			</>
		);
	}

	async function openTicket(nextSide: "buy" | "sell") {
		side = nextSide;
		await render(<Ticket />);
		await act(async () => {
			actions.resetForm();
			actions.setSide(nextSide);
		});
	}

	function status() {
		return node.querySelector("output")?.textContent;
	}

	it("blocks a valid TP with an impossible SL until it is fixed or cleared", async () => {
		await openTicket("buy");
		await type("Gain", "5");
		await type("Loss", "150");
		expect(field("TP Price").value).toBe("105.0000");
		expect(field("Loss").value).toBe("150");
		expect(status()).toBe("Enter a valid SL");
		await type("Loss", "5");
		expect(field("SL Price").value).toBe("95.0000");
		expect(status()).toBe("ready");
		await type("Loss", "0");
		expect(status()).toBe("Enter a valid SL");
		await type("Loss", "");
		expect(field("SL Price").value).toBe("");
		expect(status()).toBe("ready");
	});

	it("blocks a short with an impossible TP", async () => {
		await openTicket("sell");
		await type("Loss", "150");
		expect(field("SL Price").value).toBe("250.0000");
		await type("Gain", "100");
		expect(status()).toBe("Enter a valid TP");
		await click("Set to 25%");
		expect(field("TP Price").value).toBe("75.0000");
		expect(status()).toBe("ready");
	});

	it("blocks a zero SL price", async () => {
		await openTicket("buy");
		await type("TP Price", "110");
		await type("SL Price", "0");
		expect(status()).toBe("Enter a valid SL");
	});

	it("keeps the invalid entry when the section is reopened", async () => {
		await openTicket("buy");
		await type("Gain", "5");
		await type("Loss", "150");
		await render(null);
		await render(<Ticket />);
		expect(field("Loss").value).toBe("150");
		expect(status()).toBe("Enter a valid SL");
	});
});
