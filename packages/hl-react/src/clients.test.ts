import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { getDisplayInfoClient, getInfoClient } from "./clients";

const user = `0x${"ab".repeat(20)}` as const;
const urls: string[] = [];
const fetcher = vi.fn(async (input: RequestInfo | URL) => {
	urls.push(input instanceof Request ? input.url : String(input));
	return Response.json([]);
});

beforeEach(() => {
	urls.length = 0;
	fetcher.mockClear();
	vi.stubGlobal("__X1_INFO_PROXY__", true);
	vi.stubGlobal("window", { location: { origin: "https://x1.example" } });
	vi.stubGlobal("fetch", fetcher);
});
afterEach(() => vi.unstubAllGlobals());

it("sends the reads behind close-now straight to Hyperliquid while the proxy is enabled", async () => {
	const info = getInfoClient(false);
	await Promise.allSettled([
		info.perpDexs(),
		info.clearinghouseState({ user }),
		info.meta(),
		info.allMids(),
		info.userAbstraction({ user }),
	]);
	expect(urls).toEqual(Array(5).fill("https://api.hyperliquid.xyz/info"));
});

it("fails a trading read on the first rate limit without waiting", async () => {
	fetcher.mockResolvedValueOnce(new Response(null, { status: 429, headers: { "Retry-After": "60" } }));
	await expect(getInfoClient(false).allMids()).rejects.toMatchObject({ response: { status: 429 } });
	expect(fetcher).toHaveBeenCalledTimes(1);
});

it("routes only mainnet display reads through the proxy", async () => {
	await Promise.allSettled([
		getDisplayInfoClient(false).clearinghouseState({ user }),
		getDisplayInfoClient(true).clearinghouseState({ user }),
	]);
	expect(urls).toEqual(["https://x1.example/api/hl/info", "https://api.hyperliquid-testnet.xyz/info"]);
});
