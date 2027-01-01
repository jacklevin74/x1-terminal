import { STORAGE_KEYS } from "@/config/app";
import { isHyperliquidTestnet } from "@/config/env";
import { getDemoAddress } from "@/lib/demo/demo-mode";
export type Network = "mainnet" | "testnet";
export function getStoredNetwork(): Network {
	if (typeof window !== "undefined") {
		try {
			const network = JSON.parse(localStorage.getItem(STORAGE_KEYS.GLOBAL_SETTINGS) ?? "null")?.state?.network;
			if (network === "mainnet" || network === "testnet") return network;
		} catch {}
	}
	return isHyperliquidTestnet() ? "testnet" : "mainnet";
}
let pageNetwork: Network | undefined;
/** The network this page loaded with. A switch here or in another tab applies only after a reload. */
export function getNetwork(): Network {
	pageNetwork ??= getDemoAddress() ? "mainnet" : getStoredNetwork();
	return pageNetwork;
}
export function isTestnet() {
	return getNetwork() === "testnet";
}
/** Asset indexes and prices differ by network, so each network keeps its own saved copy. */
export function networkStorageKey(key: string) {
	return `${key}-${getNetwork()}`;
}
