// @vitest-environment jsdom
import { i18n } from "@lingui/core";
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { JurisdictionCheck } from "@/components/trade/components/jurisdiction-check";
import { TradingAccessNotice } from "@/components/trade/components/trading-access-notice";
import { assertTradingAllowed, startJurisdictionCheck } from "@/lib/trading-access";
import { useJurisdictionStore } from "@/stores/use-jurisdiction-store";

let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
	i18n.loadAndActivate({ locale: "en", messages: {} });
	useJurisdictionStore.setState({ status: "checking" });
	host = document.createElement("div");
	document.body.append(host);
	root = createRoot(host);
});
afterEach(async () => {
	await act(async () => root.unmount());
	host.remove();
	vi.unstubAllGlobals();
	vi.useRealTimers();
});

function respond(body: unknown, status = 200) {
	return vi.fn(async () => new Response(JSON.stringify(body), { status }));
}
function site(failOpen: boolean): ReactNode {
	return (
		<>
			<JurisdictionCheck failOpen={failOpen} />
			<TradingAccessNotice />
			<main>Markets and charts</main>
		</>
	);
}
async function mount(failOpen = false) {
	await act(async () => root.render(site(failOpen)));
}
const status = () => useJurisdictionStore.getState().status;

it("is closed until a check has answered", () => {
	expect(useJurisdictionStore.getInitialState().status).toBe("checking");
	expect(assertTradingAllowed).toThrow("Checking whether trading is available");
});

it("restricted: the site renders, trading is blocked, and the notice credits DB-IP", async () => {
	const fetcher = respond({ country: "US", restricted: true });
	vi.stubGlobal("fetch", fetcher);
	await mount();
	expect(fetcher).toHaveBeenCalledWith("/api/jurisdiction", { cache: "no-store", signal: expect.any(AbortSignal) });
	expect(host.querySelector("main")?.textContent).toBe("Markets and charts");
	expect(host.textContent).toContain("Trading unavailable in your jurisdiction");
	expect(host.querySelector('a[href="https://db-ip.com"]')?.textContent).toBe("IP Geolocation by DB-IP");
	expect(host.textContent).not.toContain("Try again");
	expect(assertTradingAllowed).toThrow("not available in your jurisdiction");
});

it("allowed: no notice and trading works", async () => {
	vi.stubGlobal("fetch", respond({ country: "DE", restricted: false }));
	await mount();
	expect(host.textContent).toBe("Markets and charts");
	expect(assertTradingAllowed).not.toThrow();
});

it.each([
	["a network error", vi.fn(async () => Promise.reject(new TypeError("Failed to fetch")))],
	["a 404", respond({}, 404)],
	["a missing field", respond({ country: "DE" })],
	["a non-boolean field", respond({ restricted: "false" })],
	["a non-JSON body", vi.fn(async () => new Response("<html></html>"))],
])("production: %s keeps the site up and blocks trading", async (_name, fetcher) => {
	vi.stubGlobal("fetch", fetcher);
	await mount();
	expect(status()).toBe("unavailable");
	expect(host.querySelector("main")?.textContent).toBe("Markets and charts");
	expect(host.textContent).toContain("Location check unavailable");
	expect(host.querySelector('a[href="https://db-ip.com"]')).not.toBeNull();
	expect(assertTradingAllowed).toThrow("could not verify");
});

it("production: a hung check renders the site at once and blocks trading after 4 s", async () => {
	vi.useFakeTimers();
	vi.stubGlobal(
		"fetch",
		vi.fn(() => new Promise(() => {})),
	);
	await mount();
	expect(host.querySelector("main")?.textContent).toBe("Markets and charts");
	expect(status()).toBe("checking");
	expect(assertTradingAllowed).toThrow();
	await act(async () => vi.advanceTimersByTime(4000));
	expect(status()).toBe("unavailable");
	expect(assertTradingAllowed).toThrow();
});

it("dev: a failed check fails open, a restricted answer still blocks", async () => {
	vi.stubGlobal("fetch", respond({}, 404));
	await mount(true);
	expect(assertTradingAllowed).not.toThrow();
	vi.stubGlobal("fetch", respond({ restricted: true }));
	await act(async () => void startJurisdictionCheck(true));
	expect(assertTradingAllowed).toThrow();
});

it("Try again runs a new check that can unlock trading", async () => {
	vi.stubGlobal("fetch", respond({}, 500));
	await mount();
	vi.stubGlobal("fetch", respond({ restricted: false }));
	const retry = [...host.querySelectorAll("button")].find((b) => b.textContent === "Try again");
	await act(async () => retry?.click());
	expect(status()).toBe("allowed");
	expect(host.textContent).toBe("Markets and charts");
});

it("a late answer from an older check cannot unlock trading", async () => {
	let answerOld: (value: Response) => void = () => {};
	vi.stubGlobal(
		"fetch",
		vi.fn(
			() =>
				new Promise<Response>((resolve) => {
					answerOld = resolve;
				}),
		),
	);
	startJurisdictionCheck(false);
	vi.stubGlobal("fetch", respond({ restricted: true }));
	await act(async () => void startJurisdictionCheck(false));
	await act(async () => answerOld(new Response(JSON.stringify({ restricted: false }))));
	expect(status()).toBe("restricted");
});
