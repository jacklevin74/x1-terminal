// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";

afterEach(() => {
	localStorage.clear();
	vi.unstubAllEnvs();
	vi.resetModules();
});
async function loadNetwork(value: string | undefined) {
	vi.stubEnv("VITE_HYPERLIQUID_TESTNET", value);
	vi.resetModules();
	const { STORAGE_KEYS } = await import("@/config/app");
	return { ...(await import("../network")), STORAGE_KEYS };
}
it.each([undefined, "", "false", "false\n"])("opens on mainnet when testnet is not configured (%j)", async (value) => {
	const { getNetwork, STORAGE_KEYS } = await loadNetwork(value);
	expect(getNetwork()).toBe("mainnet");
	expect(STORAGE_KEYS.GLOBAL_SETTINGS).toBe("x1-global-settings-v1-mainnet");
});
it.each(["true", "true\n"])("opens on testnet when the build asks for it (%j)", async (value) => {
	expect((await loadNetwork(value)).getNetwork()).toBe("testnet");
});
it("respects a saved network selection and keeps it for the life of the page", async () => {
	const { STORAGE_KEYS } = await loadNetwork("");
	const save = (network: string) =>
		localStorage.setItem(STORAGE_KEYS.GLOBAL_SETTINGS, JSON.stringify({ state: { network } }));
	save("testnet");
	const { getNetwork, isTestnet } = await loadNetwork("");
	expect(getNetwork()).toBe("testnet");
	// Another tab switches network. This page still has testnet markets, so it must keep testnet clients.
	save("mainnet");
	expect(getNetwork()).toBe("testnet");
	expect(isTestnet()).toBe(true);
});
it.each([undefined, "", "   "])("uses the public X1 builder when the build override is absent (%s)", async (value) => {
	vi.stubEnv("VITE_BUILDER_ADDRESS", value);
	const { BUILDER_CONFIGURED, DEFAULT_BUILDER_CONFIG } = await import("@/config/hyperliquid");
	expect(BUILDER_CONFIGURED).toBe(true);
	expect(DEFAULT_BUILDER_CONFIG).toEqual({ b: "0x95e1642b6c06e06e6ad9412a90e908dcb09f6c1a", f: 50 });
});
it.each([`0x${"0".repeat(40)}`, "invalid-builder"])(
	"disables trading for an explicit invalid override (%s)",
	async (value) => {
		vi.stubEnv("VITE_BUILDER_ADDRESS", value);
		expect((await import("@/config/hyperliquid")).BUILDER_CONFIGURED).toBe(false);
	},
);
it("sets the specified builder fee to 50 tenths of a basis point", async () => {
	vi.stubEnv("VITE_BUILDER_ADDRESS", `0x${"ab".repeat(20)}`);
	const { BUILDER_CONFIGURED, DEFAULT_BUILDER_CONFIG } = await import("@/config/hyperliquid");
	expect(BUILDER_CONFIGURED).toBe(true);
	expect(DEFAULT_BUILDER_CONFIG).toEqual({ b: `0x${"ab".repeat(20)}`, f: 50 });
});
