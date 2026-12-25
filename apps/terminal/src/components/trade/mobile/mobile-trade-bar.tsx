import { Button } from "@hypeterminal/ui";
import { t } from "@lingui/core/macro";
import { useTradeMode } from "@/hooks/use-trade-mode";
import { cn } from "@/lib/cn";
import { useSelectedMarketInfo } from "@/lib/hyperliquid";
import type { Side } from "@/lib/trade/types";
import { openMobileOrderSheet } from "@/stores/use-mobile-order-sheet-store";
import { useOrderEntryActions } from "@/stores/use-order-entry-store";

interface Props {
	autoLive: boolean;
	className?: string;
}

export function MobileTradeBar({ autoLive, className }: Props) {
	const mode = useTradeMode();
	const { data: market } = useSelectedMarketInfo();
	const { setSide } = useOrderEntryActions();
	const isSpot = market?.kind === "spot";

	function handleOpen(side: Side) {
		setSide(side);
		openMobileOrderSheet();
	}

	return (
		<div
			className={cn(
				"shrink-0 bg-surface px-3 pt-2 pb-[calc(0.5rem+env(safe-area-inset-bottom))] shadow-[0_-8px_16px_-8px_rgb(0_0_0/0.35)]",
				className,
			)}
		>
			{mode === "auto" && autoLive ? (
				<Button variant="secondary" intent="neutral" size="lg" className="w-full" onClick={openMobileOrderSheet}>
					<span className="size-2 rounded-full bg-market-up" aria-hidden="true" />
					{t`Auto trader is live`}
				</Button>
			) : (
				<div className="grid grid-cols-2 gap-2">
					<Button variant="filled" intent="up" size="lg" onClick={() => handleOpen("buy")}>
						{isSpot ? t`Buy` : t`Buy / Long`}
					</Button>
					<Button variant="filled" intent="down" size="lg" onClick={() => handleOpen("sell")}>
						{isSpot ? t`Sell` : t`Sell / Short`}
					</Button>
				</div>
			)}
		</div>
	);
}
