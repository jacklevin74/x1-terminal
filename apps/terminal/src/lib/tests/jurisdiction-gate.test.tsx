// @vitest-environment jsdom
// @vitest-environment-options { "url": "https://terminal.example/" }
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";
import { JurisdictionGate } from "@/components/trade/components/jurisdiction-gate";
import { RESTRICTED_JURISDICTION_MESSAGE } from "../jurisdiction";

const UNVERIFIED_TITLE = "Unable to verify your location";
vi.mock("@lingui/core/macro", () => ({
	t: (strings: TemplateStringsArray, ...values: unknown[]) =>
		strings.reduce((out, part, i) => out + part + (values[i] ?? ""), ""),
}));
vi.mock("wagmi", () => ({ useConnection: () => ({ isConnected: false }) }));
vi.mock("@/components/trade/components/export-key-modal", () => ({ ExportKeyModal: () => null }));
afterEach(() => {
	vi.useRealTimers();
	vi.unstubAllGlobals();
	vi.unstubAllEnvs();
});
// A deployed build: failOpen is false there because it is neither a dev build nor served from a loopback host.
async function mountDeployed(
	fetcher: (...args: never[]) => unknown,
	props: { failOpen?: boolean } = { failOpen: false },
) {
	vi.useFakeTimers();
	vi.stubGlobal("fetch", fetcher);
	const node = document.createElement("div");
	document.body.append(node);
	const root = createRoot(node);
	const trading = vi.fn(() => createElement("div", null, "Trading interface"));
	await act(async () => root.render(<JurisdictionGate {...props}>{createElement(trading)}</JurisdictionGate>));
	const advance = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));
	const cleanup = async () => {
		await act(async () => root.unmount());
		node.remove();
	};
	return { node, trading, advance, cleanup };
}
const failedFetch = async () => {
	throw new TypeError("Failed to fetch");
};
it("shows the exact requested message and never mounts trading for a restricted response", async () => {
	const fetcher = vi.fn(async () => new Response(JSON.stringify({ country: "US", restricted: true })));
	vi.stubGlobal("fetch", fetcher);
	const node = document.createElement("div");
	document.body.append(node);
	const root = createRoot(node);
	const trading = vi.fn(() => createElement("div", null, "Trading interface"));
	await act(async () => root.render(createElement(JurisdictionGate, null, createElement(trading))));
	expect(trading).not.toHaveBeenCalled();
	expect(node.textContent).toContain(RESTRICTED_JURISDICTION_MESSAGE);
	expect(fetcher).toHaveBeenCalledWith("/api/jurisdiction", { cache: "no-store", signal: expect.any(AbortSignal) });
	await act(async () => root.unmount());
	node.remove();
});
it("local builds still load without the endpoint and never label a fetch failure as a restriction", async () => {
	vi.stubGlobal(
		"fetch",
		vi.fn(async () => {
			throw new TypeError("Failed to fetch");
		}),
	);
	const node = document.createElement("div");
	document.body.append(node);
	const root = createRoot(node);
	await act(async () => root.render(createElement(JurisdictionGate, null, "Trading interface")));
	expect(node.textContent).toContain("Trading interface");
	expect(node.textContent).not.toContain(RESTRICTED_JURISDICTION_MESSAGE);
	await act(async () => root.unmount());
	node.remove();
});
it("loads trading for an unrestricted response", async () => {
	vi.stubGlobal(
		"fetch",
		vi.fn(async () => new Response(JSON.stringify({ country: "DE", restricted: false }))),
	);
	const node = document.createElement("div");
	document.body.append(node);
	const root = createRoot(node);
	await act(async () => root.render(createElement(JurisdictionGate, null, "Trading interface")));
	expect(node.textContent).toBe("Trading interface");
	await act(async () => root.unmount());
	node.remove();
});
it("deployed builds retry with backoff, then stop at a retry screen instead of loading trading", async () => {
	const fetcher = vi.fn<() => Promise<Response>>(failedFetch);
	const { node, trading, advance, cleanup } = await mountDeployed(fetcher);
	expect(fetcher).toHaveBeenCalledTimes(1);
	expect(node.textContent).toBe("Checking availability…");
	await advance(499);
	expect(fetcher).toHaveBeenCalledTimes(1);
	await advance(1);
	expect(fetcher).toHaveBeenCalledTimes(2);
	await advance(1499);
	expect(fetcher).toHaveBeenCalledTimes(2);
	expect(node.textContent).toBe("Checking availability…");
	await advance(1);
	expect(fetcher).toHaveBeenCalledTimes(3);
	expect(node.textContent).toContain(UNVERIFIED_TITLE);
	expect(node.textContent).not.toContain(RESTRICTED_JURISDICTION_MESSAGE);
	expect(node.textContent).not.toContain("unavailable to U.S. users");
	await advance(60_000);
	expect(fetcher).toHaveBeenCalledTimes(3);
	expect(trading).not.toHaveBeenCalled();

	// The Retry button starts a fresh round; a good answer then loads trading.
	fetcher.mockImplementation(async () => new Response(JSON.stringify({ country: "DE", restricted: false })));
	const retry = [...node.querySelectorAll("button")].find((button) => button.textContent === "Retry");
	await act(async () => retry?.click());
	expect(fetcher).toHaveBeenCalledTimes(4);
	expect(node.textContent).toBe("Trading interface");
	await cleanup();
});
it("fails closed by default in a production build on a non-loopback host", async () => {
	expect(window.location.hostname).toBe("terminal.example");
	vi.stubEnv("DEV", false);
	const fetcher = vi.fn(failedFetch);
	const { node, trading, advance, cleanup } = await mountDeployed(fetcher, {});
	await advance(2000);
	expect(fetcher).toHaveBeenCalledTimes(3);
	expect(node.textContent).toContain(UNVERIFIED_TITLE);
	expect(trading).not.toHaveBeenCalled();
	await cleanup();
});
it("a transient failure recovers on a later attempt without user action", async () => {
	const fetcher = vi
		.fn<() => Promise<Response>>()
		.mockRejectedValueOnce(new TypeError("Failed to fetch"))
		.mockResolvedValueOnce(new Response("bad gateway", { status: 502 }))
		.mockResolvedValue(new Response(JSON.stringify({ country: "DE", restricted: false })));
	const { node, advance, cleanup } = await mountDeployed(fetcher);
	await advance(500);
	await advance(1500);
	expect(fetcher).toHaveBeenCalledTimes(3);
	expect(node.textContent).toBe("Trading interface");
	await cleanup();
});
it("an attempt that never answers is aborted after 4 seconds and counts as a failure", async () => {
	const signals: AbortSignal[] = [];
	const fetcher = vi.fn(
		(_url: string, init: RequestInit) =>
			new Promise<Response>((_resolve, reject) => {
				const signal = init.signal as AbortSignal;
				signals.push(signal);
				signal.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError")));
			}),
	);
	const { node, trading, advance, cleanup } = await mountDeployed(fetcher);
	await advance(3999);
	expect(signals[0].aborted).toBe(false);
	await advance(1);
	expect(signals[0].aborted).toBe(true);
	await advance(500 + 4000 + 1500 + 4000);
	expect(fetcher).toHaveBeenCalledTimes(3);
	expect(node.textContent).toContain(UNVERIFIED_TITLE);
	expect(trading).not.toHaveBeenCalled();
	await cleanup();
});
it("an unknown location from the API is not treated as allowed", async () => {
	const fetcher = vi.fn(async () => new Response(JSON.stringify({ country: null, restricted: null, unknown: true })));
	const { node, trading, advance, cleanup } = await mountDeployed(fetcher);
	await advance(2000);
	expect(fetcher).toHaveBeenCalledTimes(3);
	expect(node.textContent).toContain(UNVERIFIED_TITLE);
	expect(trading).not.toHaveBeenCalled();
	await cleanup();
});
it("a restricted answer is final: no retries and no retry button", async () => {
	const fetcher = vi.fn(async () => new Response(JSON.stringify({ country: "US", restricted: true })));
	const { node, trading, advance, cleanup } = await mountDeployed(fetcher);
	await advance(60_000);
	expect(fetcher).toHaveBeenCalledTimes(1);
	expect(node.textContent).toContain(RESTRICTED_JURISDICTION_MESSAGE);
	expect(node.textContent).toContain("Restricted jurisdiction");
	expect(node.textContent).not.toContain(UNVERIFIED_TITLE);
	expect([...node.querySelectorAll("button")].some((button) => button.textContent === "Retry")).toBe(false);
	expect(trading).not.toHaveBeenCalled();
	await cleanup();
});
