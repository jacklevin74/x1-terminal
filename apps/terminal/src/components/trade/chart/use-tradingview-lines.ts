import { useMemo } from "react";
import { HL_ALL_DEXS } from "@/config/app";
import { useTradingAccount } from "@/hooks/use-trading-account";
import { positionLineStyle } from "@/lib/chart/position-line-style";
import { buildTradingLines, type TradingLineTone } from "@/lib/chart/trading-lines";
import { useSubscription, useUserPositions } from "@/lib/hyperliquid";
import { getOrderLineLabel } from "@/lib/trade/open-orders";
import { useChartMarksStore } from "@/stores/use-chart-marks-store";
import type { IChartingLibraryWidget } from "@/types/charting_library";

export interface LineTag {
	key: string;
	price: number;
	body: string;
	qty: string;
	tone: TradingLineTone;
}

export function useTradingViewLines(widget: IChartingLibraryWidget | null, symbol: string, dex?: string) {
	const hidden = useChartMarksStore((state) => state.hidden);
	const { address, isConnected } = useTradingAccount();
	const { getPosition } = useUserPositions();
	const position = isConnected ? (getPosition(symbol, dex) ?? getPosition(symbol.split(":").at(-1)!, dex)) : undefined;
	const { data } = useSubscription(
		"openOrders",
		{ user: address ?? "0x0", dex: HL_ALL_DEXS },
		{ enabled: isConnected && !!address },
	);
	const lines = useMemo(
		() =>
			!isConnected
				? []
				: buildTradingLines(
						symbol,
						position ?? undefined,
						(data && data.user?.toLowerCase() === address?.toLowerCase() ? data.orders : []).map((order) => ({
							...order,
							label: getOrderLineLabel(order),
						})),
					),
		[isConnected, address, symbol, position, data],
	);
	const tags = useMemo<LineTag[]>(
		() =>
			lines.map((line) => {
				const { body, qty } = positionLineStyle(line, { color: "", page: "", fg: "" });
				return { key: line.id, price: line.price, body, qty, tone: line.tone };
			}),
		[lines],
	);
	return widget && !hidden ? tags : [];
}
