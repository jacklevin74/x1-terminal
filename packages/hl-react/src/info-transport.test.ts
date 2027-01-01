import { afterEach, expect, it, vi } from "vitest";
import { infoTransport } from "./info-transport";

const mock = () => ({ isTestnet: false, request: vi.fn().mockResolvedValue("ok") });
const limit = { response: new Response(null, { status: 429, headers: { "Retry-After": "8" } }) };
afterEach(() => {
	vi.useRealTimers();
});
it("only proxies selected mainnet info requests", async () => {
	const direct = mock(),
		proxy = mock(),
		route = infoTransport(direct, proxy);
	const payload = { type: "candleSnapshot" };
	await route.request("info", payload);
	expect(proxy.request).toHaveBeenCalledWith("info", payload, undefined);
	await route.request("exchange", payload);
	for (const type of ["allMids", "meta", "perpDexs", "allPerpMetas", "spotMeta", "subAccounts", "maxBuilderFee"])
		await route.request("info", { type });
	await infoTransport({ ...direct, isTestnet: true }, proxy).request("info", payload);
	expect(proxy.request).toHaveBeenCalledTimes(1);
	expect(direct.request).toHaveBeenCalledTimes(9);
});
it("backs off a failing provider and returns to it after cooldown", async () => {
	vi.useFakeTimers();
	const direct = mock(),
		proxy = mock(),
		route = infoTransport(direct, proxy);
	proxy.request.mockRejectedValueOnce(limit);
	const run = () => route.request("info", { type: "candleSnapshot" });
	await run();
	await run();
	expect(proxy.request).toHaveBeenCalledTimes(1);
	expect(direct.request).toHaveBeenCalledTimes(2);
	await vi.advanceTimersByTimeAsync(30000);
	await run();
	expect(proxy.request).toHaveBeenCalledTimes(2);
});
it("honors Retry-After across reads, staggers retries and leaves writes alone", async () => {
	vi.useFakeTimers();
	const direct = mock(),
		route = infoTransport(direct);
	direct.request.mockRejectedValueOnce(limit);
	const a = route.request("info", {});
	await vi.advanceTimersByTimeAsync(0);
	const b = route.request("info", {});
	await route.request("exchange", {});
	await vi.advanceTimersByTimeAsync(7999);
	expect(direct.request).toHaveBeenCalledTimes(2);
	await vi.advanceTimersByTimeAsync(1);
	await a;
	expect(direct.request).toHaveBeenCalledTimes(3);
	await vi.advanceTimersByTimeAsync(200);
	await b;
	expect(direct.request).toHaveBeenCalledTimes(4);
});
it("drops canceled reads while waiting", async () => {
	vi.useFakeTimers();
	const direct = mock(),
		route = infoTransport(direct);
	direct.request.mockRejectedValueOnce(limit);
	const controller = new AbortController();
	const result = route.request("info", {}, controller.signal);
	await vi.advanceTimersByTimeAsync(0);
	controller.abort();
	await expect(result).rejects.toMatchObject({ name: "AbortError" });
	expect(direct.request).toHaveBeenCalledTimes(1);
});
it("never waits past the limit, even when the server asks for a longer pause", async () => {
	vi.useFakeTimers();
	const direct = mock(),
		route = infoTransport(direct);
	const long = { response: new Response(null, { status: 429, headers: { "Retry-After": "86400" } }) };
	direct.request.mockRejectedValueOnce(long);
	await expect(route.request("info", {})).rejects.toBe(long);
	await expect(route.request("info", {})).rejects.toBe(long);
	expect(direct.request).toHaveBeenCalledTimes(1);
	await vi.advanceTimersByTimeAsync(60_000);
	await expect(route.request("info", {})).resolves.toBe("ok");
});
it("rejects a backlog that cannot be served within the limit", async () => {
	vi.useFakeTimers();
	const direct = mock(),
		route = infoTransport(direct);
	direct.request.mockRejectedValueOnce(limit);
	const reads = Array.from({ length: 30 }, () => route.request("info", {}));
	const settled = Promise.allSettled(reads);
	await vi.advanceTimersByTimeAsync(0);
	const late = Promise.allSettled(Array.from({ length: 30 }, () => route.request("info", {})));
	await vi.advanceTimersByTimeAsync(10_000);
	const results = [...(await settled), ...(await late)];
	expect(results.some((r) => r.status === "fulfilled")).toBe(true);
	expect(results.some((r) => r.status === "rejected" && r.reason === limit)).toBe(true);
});
