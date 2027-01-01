// @vitest-environment jsdom
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TradingActionButton } from "@/components/trade/components/trading-action-button";
import { PositionRowActions } from "@/components/trade/positions/position-row-actions";
import { DepositModal } from "@/components/trade/tradebox/deposit-modal";
import { type ButtonContentInput, useButtonContent } from "@/lib/trade/use-button-content";
import { type JurisdictionStatus, useJurisdictionStore } from "@/stores/use-jurisdiction-store";

vi.mock("@/components/trade/auto/auto-locked-close", () => ({ AutoLockedClose: () => null }));
vi.mock("@/lib/hyperliquid", () => ({
	useTradingGuard: () => ({
		isReady: true,
		isEnabling: false,
		needsTrading: false,
		guardAction: (action: () => void) => action(),
	}),
	useDeposit: () => ({
		isArbitrum: true,
		status: "idle",
		balance: "10",
		validate: () => ({ valid: true }),
		reset: vi.fn(),
	}),
}));
vi.mock("@/hooks/use-trading-account", () => ({ useTradingAccount: () => ({ isSubaccount: false }) }));
vi.mock("@/stores/use-global-modal-store", () => ({
	useDepositModalOpen: () => true,
	useDepositModalTab: () => "deposit",
	useDepositModalActions: () => ({ close: vi.fn(), setTab: vi.fn() }),
}));
vi.mock("@/components/trade/tradebox/deposit/native-deposit-modal", () => ({
	NativeDepositModal: () => <p>Deposit address</p>,
}));
vi.mock("@/components/trade/tradebox/deposit/native-withdraw-modal", () => ({ NativeWithdrawModal: () => null }));
vi.mock("@/components/trade/tradebox/deposit/wallet-deposit-modal", () => ({ WalletDepositModal: () => null }));

let host: HTMLDivElement;
let root: Root;
beforeEach(() => {
	host = document.createElement("div");
	document.body.append(host);
	root = createRoot(host);
});
afterEach(async () => {
	await act(async () => root.unmount());
	host.remove();
});
async function render(status: JurisdictionStatus, node: ReactNode) {
	useJurisdictionStore.setState({ status });
	await act(async () => root.render(node));
	return [...document.body.querySelectorAll("button")];
}

const submit = vi.fn();
function OrderButton({ input }: { input?: Partial<ButtonContentInput> }) {
	const content = useButtonContent({
		isConnected: true,
		needsChainSwitch: false,
		isSwitchingChain: false,
		switchChain: vi.fn(),
		availableBalance: 100,
		validation: { canSubmit: true, needsApproval: false } as ButtonContentInput["validation"],
		isAgentLoading: false,
		registerStatus: "idle",
		canApprove: true,
		side: "buy",
		sideLabel: "Buy",
		isSubmitting: false,
		onConnectWallet: vi.fn(),
		onDeposit: submit,
		onRegister: submit,
		onSubmit: submit,
		...input,
	});
	return (
		<button type="button" disabled={content.disabled} onClick={content.action}>
			{content.text}
		</button>
	);
}
beforeEach(() => submit.mockClear());

describe.each([
	["checking", "Checking availability…"],
	["restricted", "Trading unavailable"],
	["unavailable", "Trading unavailable"],
] as const)("%s", (status, label) => {
	it.each([
		["submit", {}],
		["deposit", { availableBalance: 0 }],
		["approval", { validation: { canSubmit: true, needsApproval: true } as ButtonContentInput["validation"] }],
	])("the order entry button is disabled in its %s state", async (_name, input) => {
		const [button] = await render(status, <OrderButton input={input} />);
		expect(button.disabled).toBe(true);
		expect(button.textContent).toBe(label);
		await act(async () => button.click());
		expect(submit).not.toHaveBeenCalled();
	});

	it("a wallet can still be connected to view an account", async () => {
		const [button] = await render(status, <OrderButton input={{ isConnected: false }} />);
		expect(button.disabled).toBe(false);
		expect(button.textContent).toBe("Connect Wallet");
	});

	it("modal actions and position close, limit close and reverse are disabled", async () => {
		const buttons = await render(
			status,
			<>
				<TradingActionButton onClick={submit}>Confirm</TradingActionButton>
				<PositionRowActions disabled={false} closing={false} onLimit={submit} onMarket={submit} onReverse={submit} />
			</>,
		);
		expect(buttons).toHaveLength(4);
		expect(buttons[0].textContent).toBe(label);
		expect(buttons.every((button) => button.disabled)).toBe(true);
	});

	it("the deposit modal never shows a deposit address", async () => {
		await render(status, <DepositModal />);
		expect(document.body.textContent).not.toContain("Deposit address");
	});
});

it("allowed: the same controls work", async () => {
	const buttons = await render(
		"allowed",
		<>
			<OrderButton />
			<TradingActionButton onClick={submit}>Confirm</TradingActionButton>
			<PositionRowActions disabled={false} closing={false} onLimit={submit} onMarket={submit} onReverse={submit} />
		</>,
	);
	expect(buttons[0].textContent).toBe("Place Buy Order");
	for (const button of buttons) await act(async () => button.click());
	expect(submit).toHaveBeenCalledTimes(5);
	await render("allowed", <DepositModal />);
	expect(document.body.textContent).toContain("Deposit address");
});
