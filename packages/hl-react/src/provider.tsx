import type { InfoClient, SubscriptionClient } from "@nktkas/hyperliquid";
import type { ReactNode } from "react";
import { createContext, use, useRef } from "react";
import { useStore } from "zustand";
import {
	createWsReconnectTrigger,
	getDisplayInfoClient,
	getHttpTransport,
	getInfoClient,
	getSubscriptionClient,
	getWsTransport,
	initializeClients,
} from "./clients";
import { createHyperliquidConfig } from "./create-config";
import { ProviderNotFoundError } from "./errors";
import { registerChaosHarness } from "./internal/websocket/chaos";
import { registerDebugSnapshot, setDebugStore } from "./internal/websocket/debug";
import { registerHealthReport } from "./internal/websocket/health";
import type { AssertCanOrder } from "./order-assets";
import type { BuilderConfig, HyperliquidEnv } from "./signing/types";
import { createHyperliquidStore, type HyperliquidStore, type HyperliquidStoreState } from "./store";

const DIAGNOSTICS_STORAGE_KEY = "hl-diagnostics-enabled";

export interface HyperliquidContextValue {
	info: InfoClient;
	/** Charts, history and portfolio pages only. May be proxied or delayed, so never feed it into an order. */
	displayInfo: InfoClient;
	subscription: SubscriptionClient;
	env: HyperliquidEnv;
	isTestnet: boolean;
	builderConfig: BuilderConfig;
	agentName: string;
	clientKey: string;
	vaultAddress?: `0x${string}`;
	/** Throws when an order for any of these assets must not be sent. Runs before every request that places or changes an order. */
	assertCanOrder?: AssertCanOrder;
}

export const HyperliquidContext = createContext<HyperliquidContextValue | null>(null);
export const HyperliquidStoreContext = createContext<HyperliquidStore | null>(null);

export interface HyperliquidProviderProps {
	children: ReactNode;
	env: HyperliquidEnv;
	userAddress: `0x${string}` | undefined;
	vaultAddress?: `0x${string}`;
	builderConfig: BuilderConfig;
	agentName?: string;
	assertCanOrder?: AssertCanOrder;
}

function shouldExposeDiagnostics(): boolean {
	if (import.meta.env.DEV) return true;
	if (typeof window === "undefined") return false;

	try {
		const params = new URLSearchParams(window.location.search);
		const diagnosticsFlag = params.get("hl_diagnostics");

		if (diagnosticsFlag === "1" || diagnosticsFlag === "true") {
			return true;
		}

		if (diagnosticsFlag === "0" || diagnosticsFlag === "false") {
			return false;
		}

		return window.localStorage.getItem(DIAGNOSTICS_STORAGE_KEY) === "1";
	} catch {
		return false;
	}
}

export function HyperliquidProvider({
	children,
	env,
	userAddress,
	vaultAddress,
	builderConfig,
	agentName = "app",
	assertCanOrder,
}: HyperliquidProviderProps) {
	const isTestnet = env === "Testnet";

	// One store per network, so a late message from the previous network cannot reach this one.
	const storeRef = useRef<HyperliquidStore | null>(null);
	const storeEnvRef = useRef(env);
	if (!storeRef.current || storeEnvRef.current !== env) {
		initializeClients(isTestnet);
		storeEnvRef.current = env;
		storeRef.current = createHyperliquidStore(
			createHyperliquidConfig({
				httpTransport: getHttpTransport(isTestnet),
				wsTransport: getWsTransport(isTestnet),
				ssr: false,
				triggerReconnect: createWsReconnectTrigger(isTestnet),
			}),
		);
		setDebugStore(storeRef.current);
		if (import.meta.env.DEV) registerChaosHarness(storeRef.current);
		if (shouldExposeDiagnostics()) {
			registerDebugSnapshot(storeRef.current);
			registerHealthReport(storeRef.current);
		}
	}

	const clientKey = `${userAddress ?? "disconnected"}${vaultAddress ? `:${vaultAddress}` : ""}`;

	const value = {
		info: getInfoClient(isTestnet),
		displayInfo: getDisplayInfoClient(isTestnet),
		subscription: getSubscriptionClient(isTestnet),
		env,
		isTestnet,
		builderConfig,
		agentName,
		clientKey,
		vaultAddress,
		assertCanOrder,
	};

	return (
		<HyperliquidStoreContext.Provider value={storeRef.current}>
			<HyperliquidContext.Provider value={value}>{children}</HyperliquidContext.Provider>
		</HyperliquidStoreContext.Provider>
	);
}

export function useHyperliquid(): HyperliquidContextValue {
	const context = use(HyperliquidContext);
	if (!context) {
		throw new Error("useHyperliquid must be used within a HyperliquidProvider");
	}
	return context;
}

export function useHyperliquidOptional(): HyperliquidContextValue | null {
	return use(HyperliquidContext);
}

export function useHyperliquidStoreApi() {
	const store = use(HyperliquidStoreContext);
	if (!store) {
		throw new ProviderNotFoundError();
	}
	return store;
}

export function useHyperliquidStore<T>(selector: (state: HyperliquidStoreState) => T): T {
	return useStore(useHyperliquidStoreApi(), selector);
}

export function useConfig() {
	return useHyperliquidStore((state) => state.config);
}
