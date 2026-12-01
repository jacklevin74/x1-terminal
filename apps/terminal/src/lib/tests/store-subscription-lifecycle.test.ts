import { WS_RELIABILITY_LIMITS } from "@hypeterminal/hl-react/internal/websocket/reliability";
import { createHyperliquidStore, getStoreInternals } from "@hypeterminal/hl-react/store";
import { describe, expect, it, vi } from "vitest";
import { createFakeSubscription } from "./harness/subscription";

type FakeSub = { unsubscribe: ReturnType<typeof vi.fn<() => Promise<void>>>; failureSignal: AbortSignal };

function createDeferredSubscription() {
	const subscription: FakeSub = {
		unsubscribe: vi.fn(async () => {}),
		failureSignal: new AbortController().signal,
	};
	let resolve!: () => void;
	let reject!: (error: unknown) => void;
	const promise = new Promise<FakeSub>((res, rej) => {
		resolve = () => res(subscription);
		reject = rej;
	});
	return { subscription, subscribe: vi.fn(() => promise), resolve, reject };
}

const flush = () => new Promise<void>((r) => setTimeout(r, 0));

describe("store subscription lifecycle", () => {
	describe("release while the subscribe promise is pending", () => {
		it("unsubscribes the late subscription exactly once", async () => {
			const store = createHyperliquidStore({ ssr: false });
			const pending = createDeferredSubscription();

			store.getState().acquireSubscription("k", pending.subscribe);
			store.getState().releaseSubscription("k");
			pending.resolve();
			await flush();

			expect(pending.subscription.unsubscribe).toHaveBeenCalledTimes(1);
		});

		it("does not adopt a stale subscription into a re-acquired key", async () => {
			const store = createHyperliquidStore({ ssr: false });
			const { subscriptionRuntime } = getStoreInternals(store);
			const first = createDeferredSubscription();
			const second = createDeferredSubscription();

			store.getState().acquireSubscription("k", first.subscribe);
			store.getState().releaseSubscription("k");
			store.getState().acquireSubscription("k", second.subscribe);

			first.resolve();
			await flush();

			const runtime = subscriptionRuntime.get("k");
			expect(runtime?.subscription).toBeUndefined();
			expect(runtime?.promise).toBeDefined();
			expect(store.getState().subscriptions.k?.status).toBe("subscribing");
			expect(first.subscription.unsubscribe).toHaveBeenCalledTimes(1);

			second.resolve();
			await flush();

			expect(subscriptionRuntime.get("k")?.subscription).toBe(second.subscription);
			expect(store.getState().subscriptions.k?.status).toBe("active");
			expect(second.subscription.unsubscribe).not.toHaveBeenCalled();

			store.getState().releaseSubscription("k");
			await flush();
			expect(second.subscription.unsubscribe).toHaveBeenCalledTimes(1);
		});

		it("ignores a stale subscribe rejection after the key is re-acquired", async () => {
			const store = createHyperliquidStore({ ssr: false });
			const { subscriptionRuntime } = getStoreInternals(store);
			const first = createDeferredSubscription();
			const second = createDeferredSubscription();

			store.getState().acquireSubscription("k", first.subscribe);
			store.getState().releaseSubscription("k");
			store.getState().acquireSubscription("k", second.subscribe);

			first.reject(new Error("stale failure"));
			await flush();

			const runtime = subscriptionRuntime.get("k");
			expect(store.getState().subscriptions.k?.status).toBe("subscribing");
			expect(runtime?.promise).toBeDefined();
			expect(runtime?.reconnectTimer).toBeUndefined();
			expect(runtime?.reconnectAttempts).toBe(0);

			second.resolve();
			await flush();
			store.getState().releaseSubscription("k");
		});
	});

	describe("subscription limit", () => {
		function fillToLimit(store: ReturnType<typeof createHyperliquidStore>) {
			const { subscribe } = createFakeSubscription();
			for (let i = 0; i < WS_RELIABILITY_LIMITS.subscriptions.maxTrackedKeys; i++) {
				store.getState().acquireSubscription(`fill:${i}`, subscribe);
			}
			return subscribe;
		}

		it("removes the limit error entry when the rejected consumer releases", () => {
			const store = createHyperliquidStore({ ssr: false });
			const subscribe = fillToLimit(store);

			store.getState().acquireSubscription("over", subscribe);
			store.getState().acquireSubscription("over", subscribe);
			expect(store.getState().subscriptions.over?.status).toBe("error");

			store.getState().releaseSubscription("over");
			expect(store.getState().subscriptions.over?.status).toBe("error");

			store.getState().releaseSubscription("over");
			expect(store.getState().subscriptions.over).toBeUndefined();
		});

		it("does not let a rejected consumer's release drop a later consumer's subscription", async () => {
			const store = createHyperliquidStore({ ssr: false });
			const { subscriptionRuntime } = getStoreInternals(store);
			const subscribe = fillToLimit(store);

			store.getState().acquireSubscription("over", subscribe);
			store.getState().releaseSubscription("fill:0");
			store.getState().acquireSubscription("over", subscribe);
			await flush();
			expect(subscriptionRuntime.get("over")?.refCount).toBe(1);

			store.getState().releaseSubscription("over");

			expect(subscriptionRuntime.get("over")?.refCount).toBe(1);
			expect(store.getState().subscriptions.over?.status).toBe("active");

			store.getState().releaseSubscription("over");
			expect(subscriptionRuntime.has("over")).toBe(false);
			expect(store.getState().subscriptions.over).toBeUndefined();
		});
	});
});
