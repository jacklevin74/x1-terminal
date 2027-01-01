import { useOrderbookSubscription } from "@hypeterminal/hl-react";
import { useLingui } from "@lingui/react/macro";
import { formatNumber } from "@/lib/format";
import { getSpreadInfo, processLevels } from "@/lib/trade/orderbook";
import { getEstimatedSlippage } from "@/lib/trade/slippage";
import type { Side } from "@/lib/trade/types";

interface Props {
	coin: string;
	side: Side;
	size: number;
}

export function EstimatedSlippage({ coin, side, size }: Props) {
	const { t } = useLingui();
	const { data: book } = useOrderbookSubscription({ coin, fast: true, nSigFigs: 5 }, !!coin && size > 0);
	const [bids, asks] = book?.levels ?? [];
	const { mid } = getSpreadInfo(processLevels(bids, 1), processLevels(asks, 1));
	const estimate = getEstimatedSlippage(side === "buy" ? asks : bids, size, mid);
	if (!estimate) return null;

	const percent = `${estimate.exceedsBook ? ">" : ""}${formatNumber(estimate.percent, 3)}%`;
	return <span className={estimate.exceedsBook ? "text-warning" : undefined}>{t`Est. ${percent}`} / </span>;
}
