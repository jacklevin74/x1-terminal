import { useAutoManaged } from "@/hooks/use-auto-managed";
import { cn } from "@/lib/cn";
import { MobileHeader } from "./mobile-header";
import { MobileMarketBar } from "./mobile-market-bar";
import { MobileMarketPanel } from "./mobile-market-panel";
import { MobileOrderSheet } from "./mobile-order-sheet";
import { MobilePositionsView } from "./mobile-positions-view";
import { MobileTradeBar } from "./mobile-trade-bar";
import { OfflineBanner } from "./offline-banner";

interface Props {
	className?: string;
}

export function MobileTerminal({ className }: Props) {
	const auto = useAutoManaged();

	return (
		<div className={cn("h-dvh w-full flex flex-col bg-background text-fg font-sans", "overflow-hidden", className)}>
			<MobileHeader />
			<OfflineBanner />
			<main className="flex-1 min-h-0 overflow-y-auto overscroll-contain">
				<section className="flex h-[calc(100%-2.5rem)] min-h-80 flex-col">
					<MobileMarketBar />
					<MobileMarketPanel className="flex-1" />
				</section>
				<MobilePositionsView className="min-h-[60dvh] border-t border-stroke-weak" />
			</main>
			<MobileTradeBar autoLive={auto.live} />
			<MobileOrderSheet />
		</div>
	);
}
