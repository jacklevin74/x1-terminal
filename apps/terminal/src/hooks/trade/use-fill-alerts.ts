import { t } from "@lingui/core/macro";
import { useEffect, useRef } from "react";
import { useTradingAccount } from "@/hooks/use-trading-account";
import { formatNumber, formatPrice } from "@/lib/format";
import { useMarkets, useSubscription } from "@/lib/hyperliquid";
import { type FillAlert, getFillAlerts } from "@/lib/trade/fill-alerts";
import { showNotification } from "@/lib/ui/browser-notification";
import { playFillSound } from "@/lib/ui/fill-sound";
import { useFillNotifications, useFillSounds } from "@/stores/use-global-settings-store";
import { getOrderQueue, useOrderQueueActions } from "@/stores/use-order-queue-store";

export function useFillAlerts() {
	const { address, isConnected } = useTradingAccount();
	const markets = useMarkets();
	const sounds = useFillSounds();
	const notifications = useFillNotifications();
	const { addOrder, updateOrder } = useOrderQueueActions();
	const known = useRef<{ user: string; tids: Set<number> } | null>(null);
	const { data } = useSubscription(
		"userFills",
		{ user: address ?? "0x0", aggregateByTime: false },
		{ enabled: isConnected && !!address },
	);

	function announce(alert: FillAlert) {
		const market = markets.getMarket(alert.coin);
		const name = market?.shortName ?? alert.coin.split(":").at(-1) ?? alert.coin;
		const size = formatNumber(alert.size);
		const price = formatPrice(alert.price, { szDecimals: market?.szDecimals });
		const isOwnMarketOrder =
			alert.crossed && getOrderQueue().some((order) => order.market === name && order.side === alert.side);

		if (!isOwnMarketOrder) {
			const id = addOrder({ market: name, side: alert.side, size, price, status: "pending" });
			updateOrder(id, { status: "success", outcome: "filled" });
		}
		if (notifications && document.hidden) {
			showNotification(
				alert.side === "buy" ? t`Bought ${size} ${name}` : t`Sold ${size} ${name}`,
				t`Filled at ${price}`,
				`fill-${alert.oid}`,
			);
		}
	}

	useEffect(() => {
		if (!data || !address || data.user.toLowerCase() !== address.toLowerCase()) return;
		const user = address.toLowerCase();
		const previous = known.current?.user === user ? known.current.tids : null;
		known.current = { user, tids: new Set(data.fills.map((fill) => fill.tid)) };
		if (!previous) return;

		const alerts = getFillAlerts(data.fills, previous);
		const [latest] = alerts;
		if (!latest) return;
		alerts.forEach(announce);
		if (sounds) void playFillSound(latest.side).catch(() => undefined);
	}, [data, address]);
}
