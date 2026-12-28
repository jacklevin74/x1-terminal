import { WS_RELIABILITY_LIMITS } from "@hypeterminal/hl-react/internal/websocket/reliability";
import { createHyperliquidStore, getStoreInternals } from "@hypeterminal/hl-react/store";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

describe("reconnect backoff with additional consumers", () => {
	beforeEach(() => {
		vi.useFakeTimers();
	});

	afterEach(() => {
		vi.useRealTimers();
	});

	it("does not retry immediately when another consumer acquires during backoff", async () => {
		const store = createHyperliquidStore({ ssr: false });
		const { subscriptionRuntime } = getStoreInternals(store);
		const subscribe = vi.fn(async () => {
			throw new Error("down");
		});

		store.getState().acquireSubscription("k", subscribe);
		await vi.advanceTimersByTimeAsync(0);
		expect(subscribe).toHaveBeenCalledTimes(1);
		expect(subscriptionRuntime.get("k")?.reconnectTimer).toBeDefined();

		store.getState().acquireSubscription("k", subscribe);
		store.getState().acquireSubscription("k", subscribe);
		await vi.advanceTimersByTimeAsync(0);

		expect(subscribe).toHaveBeenCalledTimes(1);
		expect(subscriptionRuntime.get("k")?.refCount).toBe(3);
		expect(store.getState().subscriptions.k?.status).toBe("error");

		await vi.advanceTimersByTimeAsync(WS_RELIABILITY_LIMITS.reconnect.maxDelayMs);
		expect(subscribe.mock.calls.length).toBeGreaterThan(1);

		for (let i = 0; i < 3; i++) store.getState().releaseSubscription("k");
		expect(subscriptionRuntime.has("k")).toBe(false);
	});

	it("does not cut the cooldown short when another consumer acquires", async () => {
		const store = createHyperliquidStore({ ssr: false });
		const { subscriptionRuntime } = getStoreInternals(store);
		const subscribe = vi.fn(async () => {
			throw new Error("down");
		});

		store.getState().acquireSubscription("k", subscribe);
		for (let i = 0; i < 200 && !subscriptionRuntime.get("k")?.cooldownTimer; i++) {
			await vi.advanceTimersByTimeAsync(WS_RELIABILITY_LIMITS.reconnect.maxDelayMs);
		}
		expect(subscriptionRuntime.get("k")?.cooldownTimer).toBeDefined();
		const attempts = subscribe.mock.calls.length;

		store.getState().acquireSubscription("k", subscribe);
		await vi.advanceTimersByTimeAsync(0);

		expect(subscribe).toHaveBeenCalledTimes(attempts);
		expect(subscriptionRuntime.get("k")?.cooldownTimer).toBeDefined();

		await vi.advanceTimersByTimeAsync(WS_RELIABILITY_LIMITS.reconnect.cooldownMs);
		expect(subscribe.mock.calls.length).toBeGreaterThan(attempts);

		store.getState().releaseSubscription("k");
		store.getState().releaseSubscription("k");
		expect(subscriptionRuntime.has("k")).toBe(false);
	});
});
