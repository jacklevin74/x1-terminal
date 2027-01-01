import { type AssertCanOrder, type HyperliquidEnv, infoPersistedKey, parseAssetId } from "@hypeterminal/hl-react";
import type { AllPerpMetasResponse, SpotMetaResponse } from "@nktkas/hyperliquid";
import type { QueryClient } from "@tanstack/react-query";
import type { Network } from "@/lib/network";

const LOADING = "The market list is still loading. Try again in a moment.";
const UNKNOWN = "This market is not in the current market list. Reload the page before you place an order.";

/** Blocks orders unless the page runs on the selected network and that network's list for each asset has the asset. */
export function assertMarketsReady(
	queryClient: QueryClient,
	page: Network,
	selected: Network,
	assetIds: Parameters<AssertCanOrder>[0],
) {
	if (page !== selected) throw new Error("The network changed. Reload the page before you place an order.");
	if (assetIds.length === 0) throw new Error(UNKNOWN);
	const env: HyperliquidEnv = page === "testnet" ? "Testnet" : "Mainnet";
	const perpMetas = queryClient.getQueryData<AllPerpMetasResponse>(infoPersistedKey(env, "allPerpMetas", undefined));
	const spotMeta = queryClient.getQueryData<SpotMetaResponse>(infoPersistedKey(env, "spotMeta", undefined));

	for (const assetId of assetIds) {
		if (typeof assetId !== "number" || !Number.isSafeInteger(assetId) || assetId < 0) throw new Error(UNKNOWN);
		const asset = parseAssetId(assetId);
		if (asset.kind === "spot") {
			if (!spotMeta) throw new Error(LOADING);
			if (!spotMeta.universe.some((pair) => pair.index === asset.index)) throw new Error(UNKNOWN);
			continue;
		}
		if (!perpMetas) throw new Error(LOADING);
		// Dex 0 is the main dex, whose assets never use builder numbering.
		if (asset.kind === "builderPerp" && asset.dexIndex === 0) throw new Error(UNKNOWN);
		const dexIndex = asset.kind === "builderPerp" ? asset.dexIndex : 0;
		if (!perpMetas[dexIndex]?.universe[asset.index]) throw new Error(UNKNOWN);
	}
}
