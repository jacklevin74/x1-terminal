import { getTradingClient, tradingClientCache } from "@hypeterminal/hl-react/clients";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { describe, expect, it } from "vitest";

describe("getTradingClient cache", () => {
	it("returns the same client for the same agent wallet and network", () => {
		const account = privateKeyToAccount(generatePrivateKey());

		const client = getTradingClient(account, true);

		expect(getTradingClient(account, true)).toBe(client);
		expect(getTradingClient(account, false)).not.toBe(client);
	});

	it("keeps agent clients in the bounded trading client cache", () => {
		const first = privateKeyToAccount(generatePrivateKey());
		const firstClient = getTradingClient(first, true);
		expect(tradingClientCache.has(`trading:${first.address.toLowerCase()}:true`)).toBe(true);

		for (let i = 0; i < 8; i++) {
			getTradingClient(privateKeyToAccount(generatePrivateKey()), true);
		}

		expect(tradingClientCache.size).toBeLessThanOrEqual(4);
		expect(tradingClientCache.has(`trading:${first.address.toLowerCase()}:true`)).toBe(false);
		expect(getTradingClient(first, true)).not.toBe(firstClient);
	});
});
