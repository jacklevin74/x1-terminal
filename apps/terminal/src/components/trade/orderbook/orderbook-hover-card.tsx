import { t } from "@lingui/core/macro";
import { formatNumber } from "@/lib/format";
import type { BookHoverStats } from "@/lib/trade/orderbook-hover";

interface Props {
	stats: BookHoverStats;
	baseToken: string;
	quoteToken: string;
	priceDecimals: number;
	szDecimals: number;
}

export function OrderbookHoverCard({ stats, baseToken, quoteToken, priceDecimals, szDecimals }: Props) {
	const rows = [
		[t`Avg. price`, formatNumber(stats.avgPrice, priceDecimals)],
		[t`Sum (${quoteToken})`, formatNumber(stats.totalQuote, 1)],
		[t`Total volume (${baseToken})`, formatNumber(stats.totalBase, szDecimals)],
	];
	return (
		<div className="flex flex-col gap-0.5 rounded-xs bg-overlay px-2.5 py-2 text-xs whitespace-nowrap text-fg-muted shadow-menu">
			{rows.map(([label, value]) => (
				<span key={label}>
					{label}: <span className="text-fg-secondary tabular-nums">{value}</span>
				</span>
			))}
		</div>
	);
}
