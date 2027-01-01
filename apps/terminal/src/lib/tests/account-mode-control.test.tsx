// @vitest-environment jsdom
import { act, createElement, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { AccountModeControl } from "@/components/trade/components/account-mode-control";

const state = vi.hoisted(() => ({
	toastSuccess: vi.fn(),
	toastError: vi.fn(),
	mode: "unifiedAccount",
	address: `0x${"cd".repeat(20)}`,
	send: vi.fn(),
	refetch: vi.fn(),
	fetching: false,
	failed: false,
	stream: { status: "idle" } as {
		status: string;
		isStale?: boolean;
		data?: { userState: { abstraction: string } };
	},
}));
vi.mock("@lingui/react/macro", () => ({ useLingui: () => ({ t: String.raw }) }));
vi.mock("sonner", () => ({ toast: { success: state.toastSuccess, error: state.toastError } }));
vi.mock("wagmi", () => ({ useConnection: () => ({ address: state.address, isConnected: true }) }));
vi.mock("@/stores/use-global-settings-store", () => ({ useIsTestnet: () => false }));
vi.mock("@tanstack/react-query", () => ({
	useQuery: () => ({
		data: state.mode,
		isError: state.failed,
		isFetching: state.fetching,
		refetch: state.refetch,
	}),
}));
vi.mock("@/lib/hyperliquid", () => ({
	getInfoClient: () => ({}),
	useSubscription: () => state.stream,
	useExchange: () => ({ mutateAsync: state.send, isPending: false }),
}));
vi.mock("@hypeterminal/ui", () => {
	const Wrap = ({ children }: { children: ReactNode }) => createElement("div", null, children);
	return {
		Button: ({ children, ...props }: { children: ReactNode }) =>
			createElement("button", { type: "button", ...props }, children),
		Modal: ({ open, children }: { open: boolean; children: ReactNode }) =>
			open ? createElement("div", null, children) : null,
		ModalContent: Wrap,
		ModalHeader: Wrap,
		ModalDescription: Wrap,
		ModalTitle: Wrap,
		ModalPopup: Wrap,
	};
});
it("shows Unified and requires an explicit action before switching to Manual", async () => {
	state.mode = "unifiedAccount";
	state.send.mockReset();
	state.toastSuccess.mockReset();
	state.toastError.mockReset();
	state.refetch.mockReset();
	state.send.mockImplementation(async () => {
		state.mode = "disabled";
	});
	const node = document.createElement("div");
	const root = createRoot(node);
	await act(async () => root.render(createElement(AccountModeControl)));
	expect(node.querySelector('button[aria-label="Account mode: Unified"]')?.textContent).toBe("Unified");
	expect(state.send).not.toHaveBeenCalled();
	await act(async () => node.querySelector<HTMLButtonElement>('button[aria-label="Account mode: Unified"]')!.click());
	expect(node.textContent).toContain("Separate spot and perps balances");
	expect(state.send).not.toHaveBeenCalled();
	expect([...node.querySelectorAll("button")].find((b) => b.textContent === "Unified mode active")?.disabled).toBe(
		true,
	);
	await act(async () => node.querySelector<HTMLInputElement>('input[value="disabled"]')!.click());
	await act(async () =>
		[...node.querySelectorAll("button")].find((b) => b.textContent === "Switch to Manual")!.click(),
	);
	expect(state.send).toHaveBeenCalledExactlyOnceWith({ user: state.address, abstraction: "disabled" });
	expect(node.querySelector('button[aria-label="Account mode: Manual"]')?.textContent).toBe("Manual");
	expect(state.toastSuccess).toHaveBeenCalledWith("Manual mode is active.");
	await act(async () => root.unmount());
});
it("supports Manual to Unified and reports a rejected signature without changing the mode", async () => {
	state.mode = "default";
	state.send.mockReset();
	state.toastSuccess.mockReset();
	state.toastError.mockReset();
	state.send.mockRejectedValueOnce(new Error("User rejected signature"));
	const node = document.createElement("div");
	const root = createRoot(node);
	await act(async () => root.render(createElement(AccountModeControl)));
	expect(node.querySelector('button[aria-label="Account mode: Manual"]')?.textContent).toBe("Manual");
	await act(async () => node.querySelector<HTMLButtonElement>('button[aria-label="Account mode: Manual"]')!.click());
	await act(async () => node.querySelector<HTMLInputElement>('input[value="unifiedAccount"]')!.click());
	await act(async () =>
		[...node.querySelectorAll("button")].find((b) => b.textContent === "Switch to Unified")!.click(),
	);
	expect(state.send).toHaveBeenCalledWith({ user: state.address, abstraction: "unifiedAccount" });
	expect(state.toastError).toHaveBeenCalledWith("Signature cancelled.");
	expect(node.querySelector('button[aria-label="Account mode: Manual"]')).not.toBeNull();
	expect(state.toastSuccess).not.toHaveBeenCalled();
	await act(async () => root.unmount());
});
it("labels from the live stream but signs only after a fresh verified read", async () => {
	state.mode = "disabled";
	state.send.mockReset();
	state.stream = { status: "active", isStale: false, data: { userState: { abstraction: "unifiedAccount" } } };
	const node = document.createElement("div");
	const root = createRoot(node);
	const render = () => act(async () => root.render(createElement(AccountModeControl)));
	const submit = () => [...node.querySelectorAll("button")].find((b) => b.textContent === "Switch to Unified")!;
	await render();
	expect(node.querySelector('button[aria-label="Account mode: Unified"]')).not.toBeNull();
	state.fetching = true;
	await act(async () => node.querySelector<HTMLButtonElement>("button")!.click());
	expect(submit().disabled).toBe(true);
	state.fetching = false;
	state.failed = true;
	await render();
	expect(submit().disabled).toBe(true);
	state.failed = false;
	await render();
	expect(submit().disabled).toBe(false);
	expect(state.send).not.toHaveBeenCalled();
	await act(async () => root.unmount());
	state.stream = { status: "idle" };
});
it("ignores a stale live mode", async () => {
	state.mode = "disabled";
	state.stream = { status: "active", isStale: true, data: { userState: { abstraction: "unifiedAccount" } } };
	const node = document.createElement("div");
	const root = createRoot(node);
	await act(async () => root.render(createElement(AccountModeControl)));
	expect(node.querySelector('button[aria-label="Account mode: Manual"]')).not.toBeNull();
	await act(async () => root.unmount());
	state.stream = { status: "idle" };
});
