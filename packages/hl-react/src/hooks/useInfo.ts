import type { InfoClient } from "@nktkas/hyperliquid";
import { type UseQueryResult, useQuery } from "@tanstack/react-query";
import { useHyperliquid } from "../provider";
import { createKey } from "../query/keys";
import type { HyperliquidEnv } from "../signing/types";
import type { HyperliquidQueryError, QueryParameter } from "../types";
import type { InfoMethod, InfoParams, InfoResponse } from "../types/clients";

function callInfoMethod<M extends InfoMethod>(
	info: InfoClient,
	method: M,
	params: InfoParams<M>,
	signal: AbortSignal,
): Promise<InfoResponse<M>> {
	const fn = info[method] as (...args: unknown[]) => Promise<InfoResponse<M>>;
	return params !== undefined ? fn.call(info, params, signal) : fn.call(info, signal);
}

export const PERSISTED_QUERY_PREFIX = "persisted" as const;

export type UseInfoOptions<TResponse, TData> = QueryParameter<TResponse, TData> & {
	/**
	 * When true, the query key is prefixed with "persisted" so that a
	 * PersistQueryClientProvider configured with `shouldDehydrateQuery: q => q.queryKey[0] === "persisted"`
	 * will save this query's data to storage across reloads.
	 */
	persist?: boolean;
	/**
	 * Read through the display client, which may be proxied or delayed. The cache key is
	 * separate so these results never reach trading code. Ignores `persist`.
	 */
	display?: boolean;
};

export function useInfo<M extends InfoMethod, TData = InfoResponse<M>>(
	method: M,
	params: InfoParams<M>,
	options: UseInfoOptions<InfoResponse<M>, TData> = {},
): UseQueryResult<TData, HyperliquidQueryError> {
	const { info, displayInfo, env } = useHyperliquid();

	const { persist, display, ...queryOptions } = options;
	const standardKey = persist ? infoPersistedKey(env, method, params) : infoKey(env, method, params);
	const queryKey = display ? displayInfoKey(env, method, params) : standardKey;
	const client = display ? displayInfo : info;
	const queryFn = ({ signal }: { signal: AbortSignal }) => callInfoMethod(client, method, params, signal);

	const hasUser = params != null && typeof params === "object" && "user" in params;
	const userPresent = hasUser ? Boolean((params as { user?: string }).user) : true;
	const enabled = typeof queryOptions.enabled === "boolean" ? userPresent && queryOptions.enabled : userPresent;

	return useQuery({
		...queryOptions,
		queryKey,
		queryFn,
		enabled,
	});
}

// Every key names its network: asset indexes and prices from one network are wrong on the other.
export function infoKey<M extends InfoMethod>(env: HyperliquidEnv, method: M, params?: InfoParams<M>) {
	return [...createKey("info", method, params), env] as const;
}

export function infoPersistedKey<M extends InfoMethod>(env: HyperliquidEnv, method: M, params?: InfoParams<M>) {
	return [PERSISTED_QUERY_PREFIX, ...infoKey(env, method, params)] as const;
}

export function displayInfoKey<M extends InfoMethod>(env: HyperliquidEnv, method: M, params?: InfoParams<M>) {
	return [...createKey("display-info", method, params), env] as const;
}

export function displayInfoQueryOptions<M extends InfoMethod>(
	env: HyperliquidEnv,
	displayInfo: InfoClient,
	method: M,
	params: InfoParams<M>,
) {
	return {
		queryKey: displayInfoKey(env, method, params),
		queryFn: ({ signal }: { signal: AbortSignal }) => callInfoMethod(displayInfo, method, params, signal),
	};
}

export function infoQueryOptions<M extends InfoMethod>(
	env: HyperliquidEnv,
	info: InfoClient,
	method: M,
	params: InfoParams<M>,
) {
	return {
		queryKey: infoKey(env, method, params),
		queryFn: ({ signal }: { signal: AbortSignal }) => callInfoMethod(info, method, params, signal),
	};
}
