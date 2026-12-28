// @vitest-environment jsdom

import { useSub } from "@hypeterminal/hl-react/hooks/utils/useSub";
import { HyperliquidStoreContext } from "@hypeterminal/hl-react/provider";
import { createHyperliquidStore, getStoreInternals, type HyperliquidStore } from "@hypeterminal/hl-react/store";
import { act, createElement, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

function createFakeSubscription() {
	const failureController = new AbortController();
	return {
		subscribe: async () => ({
			unsubscribe: async () => {},
			failureSignal: failureController.signal,
		}),
		failureController,
	};
}

describe("useSub hook surface", () => {
	let store: HyperliquidStore;
	let container: HTMLDivElement;
	let root: Root;

	beforeEach(async () => {
		vi.useFakeTimers();
		vi.resetModules();
		Object.defineProperty(document, "hidden", { value: false, configurable: true });
		store = createHyperliquidStore({ ssr: false, triggerReconnect: vi.fn() });
		container = document.createElement("div");
		root = createRoot(container);
	});

	afterEach(() => {
		act(() => root.unmount());
		vi.useRealTimers();
		Object.defineProperty(document, "hidden", { value: false, configurable: true });
	});

	function Wrapper({ children }: { children: ReactNode }) {
		return createElement(HyperliquidStoreContext.Provider, { value: store }, children);
	}

	it("acquires on mount and releases on unmount", async () => {
		const key = JSON.stringify(["hl", "subscription", "l2Book", { coin: "ETH" }]);
		const { subscribe } = createFakeSubscription();

		function Consumer() {
			useSub(key, () => subscribe(), {});
			return null;
		}

		act(() => {
			root.render(createElement(Wrapper, null, createElement(Consumer)));
		});
		await act(() => vi.advanceTimersByTimeAsync(0));

		const runtime = getStoreInternals(store).subscriptionRuntime;
		expect(runtime.has(key)).toBe(true);
		expect(runtime.get(key)?.refCount).toBe(1);

		act(() => {
			root.render(createElement(Wrapper, null, null));
		});
		await act(() => vi.advanceTimersByTimeAsync(0));

		expect(runtime.has(key)).toBe(false);
	});

	it("exposes isStale that flips with store state", async () => {
		const key = JSON.stringify(["hl", "subscription", "l2Book", { coin: "BTC" }]);
		const { subscribe } = createFakeSubscription();
		let captured: { isStale: boolean; status: string } = { isStale: false, status: "idle" };

		function Consumer() {
			const result = useSub(key, () => subscribe(), {});
			captured = { isStale: result.isStale, status: result.status };
			return null;
		}

		act(() => {
			root.render(createElement(Wrapper, null, createElement(Consumer)));
		});
		await act(() => vi.advanceTimersByTimeAsync(0));

		act(() => {
			store.getState().setSubscriptionData(key, { levels: [] });
		});
		expect(captured.isStale).toBe(false);

		await act(() => vi.advanceTimersByTimeAsync(25_000));

		expect(captured.isStale).toBe(true);

		act(() => {
			store.getState().setSubscriptionData(key, { levels: [1] });
		});
		expect(captured.isStale).toBe(false);

		act(() => {
			root.render(createElement(Wrapper, null, null));
		});
		await act(() => vi.advanceTimersByTimeAsync(0));
	});

	it("plumbs maxStaleMs override to the store", async () => {
		const key = JSON.stringify(["hl", "subscription", "l2Book", { coin: "SOL" }]);
		const { subscribe } = createFakeSubscription();
		let captured = { isStale: false };

		function Consumer() {
			const result = useSub(key, () => subscribe(), { maxStaleMs: 5_000 });
			captured = { isStale: result.isStale };
			return null;
		}

		act(() => {
			root.render(createElement(Wrapper, null, createElement(Consumer)));
		});
		await act(() => vi.advanceTimersByTimeAsync(0));

		act(() => {
			store.getState().setSubscriptionData(key, {});
		});

		await act(() => vi.advanceTimersByTimeAsync(5_000));
		expect(captured.isStale).toBe(false);

		await act(() => vi.advanceTimersByTimeAsync(5_000));
		expect(captured.isStale).toBe(true);

		act(() => {
			root.render(createElement(Wrapper, null, null));
		});
		await act(() => vi.advanceTimersByTimeAsync(0));
	});

	it("does not subscribe when enabled is false", async () => {
		const key = JSON.stringify(["hl", "subscription", "trades", { coin: "ETH" }]);
		const { subscribe } = createFakeSubscription();

		function Consumer() {
			useSub(key, () => subscribe(), { enabled: false });
			return null;
		}

		act(() => {
			root.render(createElement(Wrapper, null, createElement(Consumer)));
		});
		await act(() => vi.advanceTimersByTimeAsync(0));

		const runtime = getStoreInternals(store).subscriptionRuntime;
		expect(runtime.has(key)).toBe(false);
		expect(store.getState().subscriptions[key]).toBeUndefined();

		act(() => {
			root.render(createElement(Wrapper, null, null));
		});
		await act(() => vi.advanceTimersByTimeAsync(0));
	});

	it("does not release twice when unsubscribe() is called before unmount", async () => {
		const key = JSON.stringify(["hl", "subscription", "trades", { coin: "BTC" }]);
		const { subscribe } = createFakeSubscription();
		let manualUnsubscribe: (() => Promise<void>) | undefined;

		function Manual() {
			manualUnsubscribe = useSub(key, () => subscribe(), {}).unsubscribe;
			return null;
		}
		function Other() {
			useSub(key, () => subscribe(), {});
			return null;
		}

		act(() => {
			root.render(createElement(Wrapper, null, createElement(Manual, { key: "manual" }), createElement(Other)));
		});
		await act(() => vi.advanceTimersByTimeAsync(0));

		const runtime = getStoreInternals(store).subscriptionRuntime;
		expect(runtime.get(key)?.refCount).toBe(2);

		await act(async () => {
			await manualUnsubscribe?.();
			await manualUnsubscribe?.();
		});
		expect(runtime.get(key)?.refCount).toBe(1);

		act(() => {
			root.render(createElement(Wrapper, null, createElement(Other)));
		});
		await act(() => vi.advanceTimersByTimeAsync(0));

		expect(runtime.get(key)?.refCount).toBe(1);
		expect(store.getState().subscriptions[key]).toBeDefined();
	});

	it("unsubscribe() from a disabled consumer does not release another consumer's subscription", async () => {
		const key = JSON.stringify(["hl", "subscription", "trades", { coin: "SOL" }]);
		const { subscribe } = createFakeSubscription();
		let disabledUnsubscribe: (() => Promise<void>) | undefined;

		function Disabled() {
			disabledUnsubscribe = useSub(key, () => subscribe(), { enabled: false }).unsubscribe;
			return null;
		}
		function Other() {
			useSub(key, () => subscribe(), {});
			return null;
		}

		act(() => {
			root.render(createElement(Wrapper, null, createElement(Disabled), createElement(Other)));
		});
		await act(() => vi.advanceTimersByTimeAsync(0));

		await act(async () => {
			await disabledUnsubscribe?.();
		});

		expect(getStoreInternals(store).subscriptionRuntime.get(key)?.refCount).toBe(1);
	});

	// The store subscribes once per key with the first consumer's listener, so that
	// listener (and its throttled updater) must keep delivering after the first
	// consumer unmounts while other consumers of the key are still mounted.
	it("keeps a shared throttled subscription delivering after the first consumer unmounts", async () => {
		const key = JSON.stringify(["hl", "subscription", "allMids", {}]);
		const failureSignal = new AbortController().signal;
		const listeners: Array<(data: unknown) => void> = [];
		const subscribe = (listener: (data: unknown) => void) => {
			listeners.push(listener);
			return Promise.resolve({ unsubscribe: async () => {}, failureSignal });
		};
		let seen: unknown;

		function First() {
			useSub(key, subscribe, { throttleMs: 50 });
			return null;
		}
		function Second() {
			seen = useSub(key, subscribe, { throttleMs: 50 }).data;
			return null;
		}

		act(() => {
			root.render(createElement(Wrapper, null, createElement(First, { key: "first" }), createElement(Second)));
		});
		await act(() => vi.advanceTimersByTimeAsync(0));
		expect(listeners).toHaveLength(1);

		act(() => {
			root.render(createElement(Wrapper, null, createElement(Second)));
		});
		await act(() => vi.advanceTimersByTimeAsync(0));

		await act(async () => {
			listeners[0]({ mids: 1 });
			await vi.advanceTimersByTimeAsync(100);
			listeners[0]({ mids: 2 });
			await vi.advanceTimersByTimeAsync(100);
		});

		expect(seen).toEqual({ mids: 2 });
	});
});
