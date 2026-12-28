import type { ExchangeClient } from "@nktkas/hyperliquid";

interface GuardedClient {
	assertAllowed: () => void;
	client: ExchangeClient;
}

const guardedClients = new WeakMap<ExchangeClient, GuardedClient>();

/** Wraps a client so every method runs `assertAllowed` before it signs or sends anything. */
export function guardExchangeClient(client: ExchangeClient, assertAllowed: () => void): ExchangeClient {
	const cached = guardedClients.get(client);
	if (cached?.assertAllowed === assertAllowed) return cached.client;

	const guarded = new Proxy(client, {
		get(target, property) {
			const value = Reflect.get(target, property, target);
			if (typeof value !== "function") return value;
			return async (...args: unknown[]) => {
				assertAllowed();
				return value.apply(target, args);
			};
		},
	});
	guardedClients.set(client, { assertAllowed, client: guarded });
	return guarded;
}
