import { useQuery } from "@tanstack/react-query";
import type { FundingEntry } from "@/domain/market/funding";
import { getInfoClient } from "@/lib/hyperliquid";
import { useIsTestnet } from "@/stores/use-global-settings-store";

const WINDOW_MS = 30 * 24 * 3_600_000;
const PAGE_SIZE = 500;
const MAX_PAGES = 3;

async function fetchFundingHistory(coin: string, signal: AbortSignal) {
	const entries: FundingEntry[] = [];
	let startTime = Date.now() - WINDOW_MS;
	for (let page = 0; page < MAX_PAGES; page += 1) {
		const batch = await getInfoClient().fundingHistory({ coin, startTime }, signal);
		entries.push(...batch);
		const last = batch.at(-1);
		if (!last || batch.length < PAGE_SIZE) break;
		startTime = last.time + 1;
	}
	return entries;
}

export function useFundingHistory(coin: string) {
	const isTestnet = useIsTestnet();

	return useQuery({
		queryKey: ["market", "funding-history", isTestnet, coin],
		queryFn: ({ signal }) => fetchFundingHistory(coin, signal),
		enabled: !!coin,
		staleTime: 300_000,
		refetchInterval: 300_000,
	});
}
