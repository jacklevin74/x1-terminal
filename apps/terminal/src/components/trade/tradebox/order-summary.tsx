import { Button } from "@hypeterminal/ui";
import { useLingui } from "@lingui/react/macro";
import { PencilSimpleIcon } from "@phosphor-icons/react";
import { InfoRow, InfoRowGroup } from "@/components/ui/info-row";
import { FALLBACK_VALUE_PLACEHOLDER } from "@/config/app";
import { DEFAULT_BUILDER_CONFIG } from "@/config/hyperliquid";
import type { OrderType } from "@/config/trade";
import { cn } from "@/lib/cn";
import { bpsToPercentage, formatPrice, formatUSD } from "@/lib/format";
import type { MarketKind } from "@/lib/hyperliquid";
import { isMarketExecutionOrderType } from "@/lib/trade/order-types";
import type { Side } from "@/lib/trade/types";
import { EstimatedSlippage } from "./estimated-slippage";

interface Props {
	liqPrice: number | null;
	liqWarning: boolean;
	orderValue: number;
	marginRequired: number;
	estimatedFee: number;
	feeRatesLabel: string;
	coin: string;
	side: Side;
	size: number;
	slippagePercent: number;
	szDecimals: number | undefined;
	onSlippageClick: () => void;
	orderType: OrderType;
	marketKind?: MarketKind;
}

function SummaryRow({ label, children }: { label: string; children: React.ReactNode }) {
	return <InfoRow label={label} value={children} />;
}

export function OrderSummary({
	liqPrice,
	liqWarning,
	orderValue,
	marginRequired,
	estimatedFee,
	feeRatesLabel,
	coin,
	side,
	size,
	slippagePercent,
	szDecimals,
	onSlippageClick,
	orderType,
	marketKind = "perp",
}: Props) {
	const { t } = useLingui();
	const isLeveraged = marketKind !== "spot";
	const showSlippage = isMarketExecutionOrderType(orderType);

	return (
		<InfoRowGroup>
			{isLeveraged && (
				<SummaryRow label={t`Liquidation Price`}>
					<span className={cn(liqPrice ? (liqWarning ? "text-market-down" : "text-fg") : "text-fg-muted")}>
						{liqPrice ? formatPrice(liqPrice, { szDecimals }) : FALLBACK_VALUE_PLACEHOLDER}
					</span>
				</SummaryRow>
			)}
			<SummaryRow label={t`Order Value`}>
				<span className={orderValue > 0 ? "text-fg" : "text-fg-muted"}>
					{orderValue > 0 ? formatUSD(orderValue, { compact: false }) : FALLBACK_VALUE_PLACEHOLDER}
				</span>
			</SummaryRow>
			{isLeveraged && (
				<SummaryRow label={t`Margin Required`}>
					<span className={marginRequired > 0 ? "text-fg" : "text-fg-muted"}>
						{marginRequired > 0 ? formatUSD(marginRequired, { compact: false }) : FALLBACK_VALUE_PLACEHOLDER}
					</span>
				</SummaryRow>
			)}
			{showSlippage && (
				<SummaryRow label={t`Slippage`}>
					<Button
						variant="ghost"
						intent="neutral"
						size="xxs"
						onClick={onSlippageClick}
						aria-label={t`Slippage`}
						iconRight={<PencilSimpleIcon className="size-3 text-fg-muted" />}
						className="-mr-1 tabular-nums"
					>
						<span>
							<EstimatedSlippage coin={coin} side={side} size={size} />
							{t`Max ${slippagePercent}%`}
						</span>
					</Button>
				</SummaryRow>
			)}
			<SummaryRow label={t`Est. Fee`}>
				<span className={orderValue > 0 ? "text-fg" : "text-fg-muted"}>
					{orderValue > 0 ? formatUSD(estimatedFee) : FALLBACK_VALUE_PLACEHOLDER}
				</span>
			</SummaryRow>
			<SummaryRow label={t`Taker / Maker Fee`}>{feeRatesLabel}</SummaryRow>
			{DEFAULT_BUILDER_CONFIG?.f && (
				<SummaryRow label={t`Builder Fee`}>
					<span className="text-fg-muted">{`${bpsToPercentage(DEFAULT_BUILDER_CONFIG?.f)}%`}</span>
				</SummaryRow>
			)}
		</InfoRowGroup>
	);
}
