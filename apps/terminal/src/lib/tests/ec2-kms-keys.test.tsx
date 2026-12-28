// @vitest-environment jsdom

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
	offline: false,
	create: vi.fn(),
	manage: vi.fn(),
	register: vi.fn(),
	open: vi.fn(),
	read: vi.fn(),
	polls: [] as any[],
	switchChain: vi.fn(),
	chainId: 42161,
	canRegister: false,
	subaccounts: [] as any[],
	approve: vi.fn(),
	sign: vi.fn(),
	approved: [] as any[],
	rows: [] as any[],
}));
const owner = `0x${"ab".repeat(20)}` as const,
	agent = `0x${"cd".repeat(20)}` as const;
const key = {
	id: "kms-id",
	name: "X1 KMS",
	agent,
	createdAt: Date.now(),
	validUntil: Date.now() + 86400000,
	state: "awaiting_approval",
};
const status = () => ({
	version: 1,
	supported: true,
	region: "us-east-2",
	owner,
	canCreate: true,
	pending: 0,
	capabilities: { create: true, manage: true, sign: false, register: state.canRegister },
	agents: state.rows,
});
vi.mock("wagmi", () => ({
	useConnection: () => ({ address: owner, chainId: state.chainId }),
	useSwitchChain: () => ({ mutateAsync: state.switchChain }),
	useWalletClient: () => ({ data: { signTypedData: state.sign } }),
}));
vi.mock("@/lib/hyperliquid", () => ({
	useHyperliquid: () => ({ env: "Mainnet" }),
	useExchange: () => ({ mutateAsync: state.approve }),
	useInfo: (method: string) => {
		const read = () => (method === "subAccounts" ? state.subaccounts : state.approved);
		return { data: read(), isError: false, refetch: async () => ({ data: read() }) };
	},
}));
vi.mock("@/lib/ec2-keys/api", () => ({
	EC2_UNAVAILABLE: "EC2 key service unavailable.",
	getEc2Keys: async (_owner: string, session: any) => {
		state.polls.push(session);
		if (state.offline) throw Error("offline");
		return status();
	},
	createEc2Key: (...args: any[]) => state.create(...args),
	manageEc2Key: (...args: any[]) => state.manage(...args),
	openEc2Session: (...args: any[]) => state.open(...args),
	readEc2Registration: (...args: any[]) => state.read(...args),
	registerEc2Key: (...args: any[]) => state.register(...args),
	ec2AgentName: (k: any) => `X1K${k.agent.slice(2, 14)} valid_until ${k.validUntil}`,
}));

import { Ec2KmsKeys } from "@/components/api-wallets/ec2-kms-keys";

let cleanup: (() => Promise<void>) | undefined;
afterEach(async () => {
	await cleanup?.();
	state.offline = false;
	state.polls = [];
	state.rows = [];
	state.approved = [];
	state.subaccounts = [];
	state.canRegister = false;
	state.chainId = 42161;
	vi.clearAllMocks();
});
async function mount() {
	const client = new QueryClient({ defaultOptions: { queries: { retry: false } } }),
		node = document.createElement("div"),
		root = createRoot(node),
		authorized = vi.fn();
	document.body.append(node);
	cleanup = async () => {
		await act(async () => root.unmount());
		client.clear();
		node.remove();
	};
	await act(async () => {
		root.render(
			<QueryClientProvider client={client}>
				<Ec2KmsKeys onAuthorized={authorized} />
			</QueryClientProvider>,
		);
	});
	await act(async () => {
		await new Promise((r) => setTimeout(r, 30));
	});
	return { node, authorized };
}
const button = (node: ParentNode, label: string) =>
	[...node.querySelectorAll("button")].find((b) => b.textContent === label)!;
const labelled = (label: string) => document.body.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`)!;
it("shows connected creation controls without creating or signing anything on mount", async () => {
	const { node } = await mount();
	expect(node.textContent).toContain("EC2 connected");
	expect(button(node, "Create KMS key").disabled).toBe(false);
	expect(state.create).not.toHaveBeenCalled();
	expect(state.sign).not.toHaveBeenCalled();
	expect(state.approve).not.toHaveBeenCalled();
	state.create.mockResolvedValue({ ...status(), createdAgentId: key.id, agents: [key] });
	await act(async () => button(node, "Create KMS key").click());
	expect(state.create).toHaveBeenCalledWith(expect.objectContaining({ owner, name: "X1 KMS", days: 30 }));
	expect(node.textContent).toContain("Awaiting owner approval");
	expect(node.textContent).toContain("does not register a bot");
	expect(state.approve).not.toHaveBeenCalled();
});
it("fails closed when the EC2 service is disconnected and never mentions an SSH tunnel", async () => {
	state.offline = true;
	const { node } = await mount();
	expect(button(node, "Create KMS key").disabled).toBe(true);
	expect(node.textContent).toContain("EC2 key service unavailable");
	expect(node.textContent).not.toMatch(/ssh|tunnel/i);
	expect(state.create).not.toHaveBeenCalled();
});
it("authorizes only on explicit action and verifies approval before reporting success", async () => {
	state.rows = [key];
	const { node, authorized } = await mount();
	state.approve.mockImplementationOnce(async () => {
		state.approved = [{ address: agent, name: "X1Kcdcdcdcdcdcd", validUntil: key.validUntil }];
		return { status: "ok" };
	});
	await act(async () => button(node, "Authorize on Hyperliquid").click());
	expect(state.approve).toHaveBeenCalledWith({
		agentAddress: agent,
		agentName: `X1K${agent.slice(2, 14)} valid_until ${key.validUntil}`,
	});
	expect(authorized).toHaveBeenCalledOnce();
	expect(node.textContent).toContain("No bot or remote trade signing was enabled");
});
it("delete asks for confirmation, warns to remove the Hyperliquid wallet, and signs only on confirm", async () => {
	state.rows = [key];
	const { node } = await mount();
	await act(async () => labelled("Delete KMS key X1 KMS").click());
	expect(state.manage).not.toHaveBeenCalled();
	expect(document.body.textContent).toContain("Also remove this key’s Hyperliquid API wallet");
	state.manage.mockImplementationOnce(async () => {
		state.rows = [{ ...key, state: "pending_deletion", deletionDate: Date.now() + 30 * 86400000 }];
		return { ...status(), updatedAgentId: key.id };
	});
	await act(async () => button(document.body, "Confirm delete").click());
	expect(state.manage).toHaveBeenCalledWith(expect.objectContaining({ op: "delete", owner, id: key.id }));
	expect(state.manage.mock.calls[0][0]).not.toHaveProperty("days");
	expect(node.querySelector("[data-kms-state]")?.getAttribute("data-kms-state")).toBe("pending_deletion");
	expect(node.textContent).toContain("Remove its Hyperliquid API wallet");
	expect(labelled("Cancel deletion of KMS key X1 KMS")).toBeTruthy();
	expect(button(node, "Authorize on Hyperliquid").disabled).toBe(true);
});
it("disabled keys offer Enable, block Hyperliquid authorization, and a cancelled dialog sends nothing", async () => {
	state.rows = [{ ...key, state: "disabled" }];
	const { node } = await mount();
	expect(node.textContent).toContain("Disabled");
	expect(button(node, "Authorize on Hyperliquid").disabled).toBe(true);
	await act(async () => labelled("Enable KMS key X1 KMS").click());
	await act(async () => button(document.body, "Cancel").click());
	expect(state.manage).not.toHaveBeenCalled();
	await act(async () => labelled("Rename KMS key X1 KMS").click());
	expect(button(document.body, "Confirm rename").disabled).toBe(true);
});

const signerKey = {
	...key,
	kmsKeyArn: "arn:aws:kms:us-east-2:698936856402:key/11111111-2222-3333-4444-555555555555",
	registration: null as any,
};
const registration = {
	registered: true,
	enabled: true,
	vault: null,
	mainAccount: owner,
	maxGrossLev: "",
	maxOrderUsd: "100",
	maxLeverageSetting: "",
	maxOrdersPerMin: "",
	dexes: [],
	unconfirmed: [],
};
const approval = { address: agent, name: "X1K", validUntil: key.validUntil };
const reply = (row: any) => async () => {
	state.rows = [row];
	return { ...status(), updatedAgentId: key.id };
};
function setInput(label: string, value: string) {
	const input = document.body.querySelector<HTMLInputElement>(`input[aria-label="${label}"]`)!;
	Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, value);
	input.dispatchEvent(new Event("input", { bubbles: true }));
}
it("offers no registration when the service does not support it", async () => {
	state.rows = [key];
	state.approved = [approval];
	const { node } = await mount();
	expect(node.querySelector("[data-kms-registration]")).toBeNull();
	expect(button(node, "Register with signer")).toBeUndefined();
});
it("registers only after Hyperliquid approval, on Arbitrum, with the limits the owner entered", async () => {
	state.canRegister = true;
	state.rows = [signerKey];
	const first = await mount();
	expect(first.node.textContent).toContain("Signer: Not registered");
	expect(button(first.node, "Register with signer").disabled).toBe(true);
	await cleanup?.();
	state.approved = [approval];
	state.chainId = 1;
	const { node } = await mount();
	await act(async () => button(node, "Register with signer").click());
	expect(state.register).not.toHaveBeenCalled();
	await act(async () => setInput("Max order (USD)", "9999"));
	expect(button(document.body, "Sign registration").disabled).toBe(true);
	await act(async () => setInput("Max order (USD)", "100"));
	state.register.mockImplementationOnce(reply({ ...signerKey, registration: { ...registration, enabled: false } }));
	await act(async () => button(document.body, "Sign registration").click());
	expect(state.switchChain).toHaveBeenCalledWith({ chainId: 42161 });
	expect(state.switchChain.mock.invocationCallOrder[0]).toBeLessThan(state.register.mock.invocationCallOrder[0]);
	expect(state.register).toHaveBeenCalledWith(
		expect.objectContaining({
			action: "register",
			owner,
			binding: { vault: null, mainAccount: owner },
			limits: expect.objectContaining({ maxOrderUsd: "100", maxGrossLev: "", dexes: [] }),
		}),
	);
	expect(node.textContent).toContain("Registered, signing disabled");
	expect(node.querySelector("[data-kms-registration]")?.classList).not.toContain("text-warning");
	expect(button(node, "Enable signing").classList).not.toContain("text-warning");
	state.register.mockImplementationOnce(reply({ ...signerKey, registration }));
	await act(async () => button(node, "Enable signing").click());
	expect(state.register.mock.calls[1][0].action).toBe("enable");
	expect(node.textContent).toContain("Signing enabled");
});
const disabledRecord = { ...registration, enabled: false };
async function mountEnabled(row: any = { ...signerKey, registration }) {
	state.canRegister = true;
	state.rows = [row];
	state.approved = [approval];
	return mount();
}
it("disables the signer record first, then the KMS key", async () => {
	const { node } = await mountEnabled();
	await act(async () => labelled("Disable KMS key X1 KMS").click());
	expect(document.body.textContent).toContain("Confirm 2 times");
	state.register.mockImplementationOnce(reply({ ...signerKey, registration: disabledRecord }));
	state.manage.mockImplementationOnce(reply({ ...signerKey, state: "disabled", registration: disabledRecord }));
	await act(async () => button(document.body, "Confirm disable").click());
	expect(state.register.mock.invocationCallOrder[0]).toBeLessThan(state.manage.mock.invocationCallOrder[0]);
	expect(state.register.mock.calls[0][0].action).toBe("disable");
	expect(state.manage.mock.calls[0][0].op).toBe("disable");
	expect(state.open).not.toHaveBeenCalled();
	expect(node.textContent).toContain("KMS key disabled");
	expect(button(node, "Finish disabling")).toBeUndefined();
});
it.each(["disable", "delete"] as const)("never touches KMS when the signer part of %s is abandoned", async (op) => {
	const { node } = await mountEnabled();
	await act(async () => labelled(`${op === "disable" ? "Disable" : "Delete"} KMS key X1 KMS`).click());
	state.register.mockRejectedValueOnce(Error("User rejected the request."));
	await act(async () => button(document.body, `Confirm ${op}`).click());
	expect(state.manage).not.toHaveBeenCalled();
	expect(document.body.querySelector("[role=alert]")?.textContent).toContain("The KMS key was not changed");
	expect(node.textContent).toContain("Signer: Signing enabled");
});
it("an abandoned KMS signature leaves the signer disabled and can be finished with one signature", async () => {
	const { node } = await mountEnabled();
	await act(async () => labelled("Delete KMS key X1 KMS").click());
	state.register.mockImplementationOnce(reply({ ...signerKey, registration: disabledRecord }));
	state.manage.mockRejectedValueOnce(Error("User rejected the request."));
	await act(async () => button(document.body, "Confirm delete").click());
	expect(document.body.querySelector("[role=alert]")?.textContent).toMatch(
		/Signing disabled at the signer.*User rejected.*Finish deleting/,
	);
	await act(async () => button(document.body, "Cancel").click());
	expect(node.textContent).toContain("signing disabled — KMS key still enabled");
	expect(button(node, "Finish deleting").classList).toContain("text-warning");
	await act(async () => button(node, "Finish deleting").click());
	expect(document.body.textContent).toContain("Confirm with your owner wallet signature");
	state.manage.mockImplementationOnce(reply({ ...signerKey, state: "pending_deletion", registration: disabledRecord }));
	await act(async () => button(document.body, "Confirm delete").click());
	expect(state.register).toHaveBeenCalledOnce();
	expect(state.manage).toHaveBeenCalledTimes(2);
	expect(button(node, "Finish deleting")).toBeUndefined();
});
it("still lets the owner finish a disable left half done by the earlier KMS-first order", async () => {
	const { node } = await mountEnabled({ ...signerKey, state: "disabled", registration });
	expect(node.textContent).toContain("Still enabled — finish disabling");
	expect(node.querySelector("[data-kms-registration]")?.classList).toContain("text-warning");
	expect(button(node, "Finish disabling").classList).toContain("bg-warning-soft");
	state.register.mockImplementationOnce(reply({ ...signerKey, state: "disabled", registration: disabledRecord }));
	await act(async () => button(node, "Finish disabling").click());
	expect(state.register.mock.calls[0][0].action).toBe("disable");
	expect(state.manage).not.toHaveBeenCalled();
	expect(node.textContent).toContain("Registered, signing disabled");
});
const locked = { ...key, registration: { registered: true, enabled: true, unconfirmed: [] } };
const session = { token: "ab".repeat(32), expiresAt: Date.now() + 900000 };
it("polls without a signature, signs once for the details, then reuses the session", async () => {
	const { node } = await mountEnabled(locked);
	expect(node.textContent).toContain("Signer: Signing enabled");
	expect(state.open).not.toHaveBeenCalled();
	expect(state.polls).toEqual([null]);
	state.open.mockImplementationOnce(async () => {
		state.rows = [{ ...signerKey, registration }];
		return { status: status(), session };
	});
	const limits = labelled("Signer limits for KMS key X1 KMS");
	await act(async () => limits.click());
	expect(document.body.querySelector<HTMLInputElement>('input[aria-label="Max order (USD)"]')?.value).toBe("100");
	await act(async () => button(document.body, "Cancel").click());
	await act(async () => button(node, "Refresh KMS").click());
	expect(state.polls.at(-1)).toEqual(session);
	await act(async () => labelled("Signer limits for KMS key X1 KMS").click());
	expect(state.open).toHaveBeenCalledOnce();
});
it("changes nothing when the owner refuses to open a session", async () => {
	await mountEnabled(locked);
	await act(async () => labelled("Disable KMS key X1 KMS").click());
	expect(document.body.textContent).toContain("Confirm 3 times");
	state.open.mockRejectedValueOnce(Error("User rejected the request."));
	await act(async () => button(document.body, "Confirm disable").click());
	expect(document.body.querySelector("[role=alert]")?.textContent).toContain("User rejected");
	expect(state.register).not.toHaveBeenCalled();
	expect(state.manage).not.toHaveBeenCalled();
});
it("refreshes the live signer state and shows what an administrator changed", async () => {
	state.chainId = 1;
	const { node } = await mountEnabled(locked);
	state.read.mockImplementationOnce(
		reply({ ...signerKey, registration: { ...disabledRecord, signedAt: 9999999999999, problem: null } }),
	);
	await act(async () => labelled("Refresh signer state of KMS key X1 KMS").click());
	expect(state.switchChain).toHaveBeenCalledWith({ chainId: 42161 });
	expect(state.read).toHaveBeenCalledWith(expect.objectContaining({ owner, id: key.id }));
	expect(state.open).not.toHaveBeenCalled();
	expect(node.textContent).toContain("Signer state refreshed: Registered, signing disabled");
	expect(node.textContent).toContain("Locked by an administrator");
});
it("refuses to enable a binding that is not one of the owner's subaccounts", async () => {
	const vault = `0x${"ef".repeat(20)}`;
	state.canRegister = true;
	state.approved = [approval];
	state.subaccounts = [{ name: "Other", subAccountUser: vault, master: agent }];
	state.rows = [{ ...signerKey, registration: { ...registration, enabled: false, vault, mainAccount: null } }];
	const { node } = await mount();
	await act(async () => button(node, "Enable signing").click());
	expect(state.register).not.toHaveBeenCalled();
	expect(node.textContent).toContain("not one of your subaccounts");
});
