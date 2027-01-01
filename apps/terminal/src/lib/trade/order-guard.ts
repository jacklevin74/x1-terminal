import { type HyperliquidEnv, infoPersistedKey } from "@hypeterminal/hl-react";
import type { QueryClient } from "@tanstack/react-query";
import type { Network } from "@/lib/network";

/** Blocks orders unless the page runs on the selected network and has that network's market list. */
export function assertMarketsReady(queryClient: QueryClient, page: Network, selected: Network) {
	if (page !== selected) throw new Error("The network changed. Reload the page before you place an order.");
	const env: HyperliquidEnv = page === "testnet" ? "Testnet" : "Mainnet";
	const loaded = (["allPerpMetas", "spotMeta"] as const).every((method) =>
		queryClient.getQueryData(infoPersistedKey(env, method, undefined)),
	);
	if (!loaded) throw new Error("The market list is still loading. Try again in a moment.");
}
