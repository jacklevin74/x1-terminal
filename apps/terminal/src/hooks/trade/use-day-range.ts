import { useQuery } from "@tanstack/react-query";
import { getDayRange } from "@/domain/market";
import { getInfoClient } from "@/lib/hyperliquid";
import { useIsTestnet } from "@/stores/use-global-settings-store";

const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;

export function useDayRange(coin: string) {
	const isTestnet = useIsTestnet();

	return useQuery({
		queryKey: ["market", "day-range", isTestnet, coin],
		queryFn: async ({ signal }) => {
			const startTime = Date.now() - DAY_MS;
			return getDayRange(await getInfoClient().candleSnapshot({ coin, interval: "1h", startTime }, signal));
		},
		enabled: !!coin,
		staleTime: 60_000,
		refetchInterval: 60_000,
	});
}
