import { afterEach, expect, it, vi } from "vitest";

afterEach(() => {
	vi.unstubAllGlobals();
	vi.resetModules();
});

async function load(globals: Record<string, unknown> = {}) {
	const target = Object.assign(new EventTarget(), globals);
	vi.stubGlobal("window", target);
	const { getPhantomProvider } = await import("../wallet/phantom-provider");
	return { target, getPhantomProvider };
}

function announce(target: EventTarget, rdns: string, provider: unknown) {
	target.dispatchEvent(new CustomEvent("eip6963:announceProvider", { detail: { info: { rdns }, provider } }));
}

it("prefers Phantom's own namespace", async () => {
	const own = { request: vi.fn() };
	const { getPhantomProvider } = await load({ phantom: { ethereum: own }, ethereum: { isPhantom: true } });
	expect(getPhantomProvider()).toBe(own);
});

it("uses only Phantom's EIP-6963 announcement", async () => {
	const { target, getPhantomProvider } = await load();
	announce(target, "io.rabby", { request: vi.fn() });
	expect(getPhantomProvider()).toBeUndefined();
	const phantom = { request: vi.fn() };
	announce(target, "app.phantom", phantom);
	expect(getPhantomProvider()).toBe(phantom);
});

it("falls back to an injected provider flagged as Phantom", async () => {
	const phantom = { isPhantom: true };
	const { getPhantomProvider } = await load({ ethereum: { providers: [{ isRabby: true }, phantom] } });
	expect(getPhantomProvider()).toBe(phantom);
});
