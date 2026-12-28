// @vitest-environment jsdom

import type { ExchangeMethod } from "@hypeterminal/hl-react";
import { guardExchangeClient } from "@hypeterminal/hl-react/guard-exchange-client";
import { useExchange } from "@hypeterminal/hl-react/hooks/useExchange";
import { i18n } from "@lingui/core";
import type { ExchangeClient } from "@nktkas/hyperliquid";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { signedCall } from "@/lib/auto-trader/api";
import { createEc2Key, manageEc2Key, registerEc2Key } from "@/lib/ec2-keys/api";
import { useDeposit } from "@/lib/hyperliquid/use-deposit";
import { useBridgeExecutor } from "@/lib/lifi/use-bridge";
import type { BridgeQuote } from "@/lib/lifi/use-quote";
import { sendSolDeposit } from "@/lib/solana/phantom-deposit";
import { assertTradingAllowed } from "@/lib/trading-access";
import { type JurisdictionStatus, useJurisdictionStore } from "@/stores/use-jurisdiction-store";

const OWNER = `0x${"ab".repeat(20)}` as const;
const state = vi.hoisted(() => ({
	exchange: {} as Record<string, unknown>,
	write: vi.fn(),
	executeRoute: vi.fn(),
	getSolSourceWallet: vi.fn(),
}));

vi.mock("@tanstack/react-query", () => ({
	useMutation: (options: { mutationFn: unknown }) => ({ mutateAsync: options.mutationFn }),
}));
vi.mock("@hypeterminal/hl-react/provider", () => ({
	useHyperliquid: () => ({
		assertWriteAllowed: assertTradingAllowed,
		builderConfig: { b: `0x${"cd".repeat(20)}`, f: 50 },
		clientKey: "test",
	}),
}));
vi.mock("@hypeterminal/hl-react/hooks/useClients", () => ({
	useHyperliquidClients: () => ({ trading: state.exchange, user: state.exchange }),
}));
vi.mock("wagmi", () => ({
	useChainId: () => 42161,
	useConnection: () => ({ address: `0x${"ab".repeat(20)}` }),
	useReadContract: () => ({ data: 100_000_000n, refetch: vi.fn() }),
	useSwitchChain: () => ({ mutate: vi.fn(), isPending: false, error: null }),
	useWaitForTransactionReceipt: () => ({ isLoading: false, isSuccess: false, error: null }),
	useWriteContract: () => ({ mutate: state.write, isPending: false, error: null, reset: vi.fn() }),
}));
vi.mock("@/lib/network", () => ({ isTestnet: () => false, getNetwork: () => "mainnet" }));
vi.mock("@lifi/sdk", () => ({
	convertQuoteToRoute: (step: unknown) => step,
	executeRoute: state.executeRoute,
}));
vi.mock("@/lib/solana/source-wallet", () => ({
	getSolSourceWallet: state.getSolSourceWallet,
	connectSolSource: vi.fn(),
}));

const BLOCKED: JurisdictionStatus[] = ["checking", "restricted", "unavailable"];
const METHODS: ExchangeMethod[] = [
	"order",
	"twapOrder",
	"twapCancel",
	"cancel",
	"modify",
	"updateLeverage",
	"sendAsset",
	"spotSend",
	"userSetAbstraction",
	"approveAgent",
	"approveBuilderFee",
];
const set = (status: JurisdictionStatus) => useJurisdictionStore.setState({ status });

beforeEach(() => {
	i18n.loadAndActivate({ locale: "en", messages: {} });
	state.exchange = Object.fromEntries(METHODS.map((method) => [method, vi.fn(async () => ({ status: "ok" }))]));
	state.write.mockReset();
	state.executeRoute.mockReset().mockResolvedValue({ steps: [] });
	state.getSolSourceWallet.mockReset();
});

async function renderHook<T>(hook: () => T): Promise<{ current: T }> {
	const result = {} as { current: T };
	function Probe() {
		result.current = hook();
		return null;
	}
	const root = createRoot(document.createElement("div"));
	await act(async () => root.render(<Probe />));
	return result;
}

const BLOCK_MESSAGE = /trading is available in your location|not available in your jurisdiction/;

describe.each(BLOCKED)("while the jurisdiction status is %s", (status) => {
	beforeEach(() => set(status));

	it.each(METHODS)("useExchange(%s) never reaches the client or opens trading setup", (method) => {
		const setup = vi.fn();
		window.addEventListener("x1:setup", setup);
		const mutation = useExchange(method) as unknown as { mutateAsync: (params: unknown) => unknown };
		expect(() => mutation.mutateAsync({})).toThrow(BLOCK_MESSAGE);
		expect(state.exchange[method]).not.toHaveBeenCalled();
		expect(setup).not.toHaveBeenCalled();
		window.removeEventListener("x1:setup", setup);
	});

	it("raw exchange clients reject subaccount creation and transfers", async () => {
		const createSubAccount = vi.fn();
		const subAccountTransfer = vi.fn();
		const raw = { createSubAccount, subAccountTransfer } as unknown as ExchangeClient;
		const client = guardExchangeClient(raw, assertTradingAllowed);
		await expect(client.createSubAccount({ name: "x" })).rejects.toThrow(BLOCK_MESSAGE);
		await expect(client.subAccountTransfer({ subAccountUser: OWNER, isDeposit: true, usd: 1 })).rejects.toThrow(
			BLOCK_MESSAGE,
		);
		expect(createSubAccount).not.toHaveBeenCalled();
		expect(subAccountTransfer).not.toHaveBeenCalled();
	});

	it("USDC deposits do not open the wallet", async () => {
		const hook = await renderHook(useDeposit);
		expect(() => hook.current.deposit("10")).toThrow(BLOCK_MESSAGE);
		expect(state.write).not.toHaveBeenCalled();
	});

	it("bridge routes are not executed", async () => {
		const hook = await renderHook(useBridgeExecutor);
		let outcome: string | undefined;
		await act(async () => {
			outcome = await hook.current.execute({ step: {}, toAmount: "1" } as unknown as BridgeQuote);
		});
		expect(outcome).toBe("error");
		expect(state.executeRoute).not.toHaveBeenCalled();
	});

	it("SOL deposits do not reach the wallet", async () => {
		await expect(sendSolDeposit("x", "1", vi.fn(), vi.fn())).rejects.toThrow(BLOCK_MESSAGE);
		expect(state.getSolSourceWallet).not.toHaveBeenCalled();
	});

	it.each(["register", "settings", "resume", "flatten"] as const)("Auto Trader %s is not signed", async (action) => {
		const sign = vi.fn();
		const fetcher = vi.fn();
		await expect(signedCall(action, {}, { master: OWNER, sign, assertAccount: vi.fn(), fetcher })).rejects.toThrow(
			BLOCK_MESSAGE,
		);
		expect(fetcher).not.toHaveBeenCalled();
		expect(sign).not.toHaveBeenCalled();
	});

	it.each(["pause", "remove"] as const)("Auto Trader %s stays available", async (action) => {
		const fetcher = vi.fn().mockRejectedValue(new Error("reached the service"));
		await expect(
			signedCall(action, {}, { master: OWNER, sign: vi.fn(), assertAccount: vi.fn(), fetcher }),
		).rejects.not.toThrow(BLOCK_MESSAGE);
		expect(fetcher).toHaveBeenCalled();
	});

	it("KMS keys cannot be created, enabled or registered, but can be disabled", async () => {
		const sign = vi.fn();
		const fetcher = vi.fn().mockRejectedValue(new Error("offline"));
		const signer = { sign, fetcher, assertOwner: vi.fn(), owner: OWNER };
		const registration = {
			...signer,
			key: { id: "1", agent: OWNER, kmsKeyArn: null },
			binding: {},
			limits: {},
		} as unknown as Omit<Parameters<typeof registerEc2Key>[0], "action">;
		await expect(createEc2Key({ ...signer, name: "bot", days: 30 })).rejects.toThrow(BLOCK_MESSAGE);
		await expect(manageEc2Key({ ...signer, op: "enable", id: "a".repeat(32) })).rejects.toThrow(BLOCK_MESSAGE);
		for (const action of ["register", "enable", "update"] as const)
			await expect(registerEc2Key({ ...registration, action })).rejects.toThrow(BLOCK_MESSAGE);
		expect(signer.assertOwner).not.toHaveBeenCalled();
		await expect(manageEc2Key({ ...signer, op: "disable", id: "a".repeat(32) })).rejects.not.toThrow(BLOCK_MESSAGE);
		expect(signer.assertOwner).toHaveBeenCalled();
		expect(sign).not.toHaveBeenCalled();
	});
});

describe("when trading is allowed", () => {
	beforeEach(() => set("allowed"));

	it.each(METHODS)("useExchange(%s) reaches the client", async (method) => {
		const mutation = useExchange(method) as unknown as { mutateAsync: (params: unknown) => Promise<unknown> };
		await expect(mutation.mutateAsync({})).resolves.toEqual({ status: "ok" });
		expect(state.exchange[method]).toHaveBeenCalledTimes(1);
	});

	it("raw exchange clients forward calls with their own receiver", async () => {
		class Client {
			#secret = "ok";
			async createSubAccount({ name }: { name: string }) {
				return `${this.#secret}:${name}`;
			}
		}
		const raw = new Client() as unknown as ExchangeClient;
		const client = guardExchangeClient(raw, assertTradingAllowed);
		await expect(client.createSubAccount({ name: "x" })).resolves.toBe("ok:x");
		expect(guardExchangeClient(raw, assertTradingAllowed)).toBe(client);
	});

	it("deposits and bridges proceed", async () => {
		const deposit = await renderHook(useDeposit);
		deposit.current.deposit("10");
		expect(state.write).toHaveBeenCalledTimes(1);
		const bridge = await renderHook(useBridgeExecutor);
		await act(async () => {
			await bridge.current.execute({ step: {}, toAmount: "1" } as unknown as BridgeQuote);
		});
		expect(state.executeRoute).toHaveBeenCalledTimes(1);
	});
});
