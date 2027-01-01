import { type ReactNode, Suspense } from "react";
import { TradingAccessNotice } from "@/components/trade/components/trading-access-notice";
import { APP_HEADER_OFFSET_CLASS, APP_HEADER_PLUS_BANNER_OFFSET_CLASS } from "@/config/layout";
import { useIsMobile } from "@/hooks/use-mobile";
import { cn } from "@/lib/cn";
import { createLazyComponent } from "@/lib/lazy";
import { useIsTestnet } from "@/stores/use-global-settings-store";
import { TopNav } from "../trade/header/top-nav";
import { MobileHeader } from "../trade/mobile/mobile-header";
import { TestnetBanner } from "../trade/testnet-banner";

const GlobalModals = createLazyComponent(() => import("../trade/components/global-modals"), "GlobalModals");

interface Props {
	children: ReactNode;
}

export function ApiShell({ children }: Props) {
	const isMobile = useIsMobile();
	const isTestnet = useIsTestnet();

	return (
		<>
			{isMobile ? (
				<div className="min-h-dvh w-full bg-background font-sans text-fg">
					<MobileHeader />
					<TradingAccessNotice className="mx-auto mt-3 w-[calc(100%-1.5rem)] max-w-3xl" />
					{children}
				</div>
			) : (
				<div
					className={cn(
						"min-h-dvh w-full bg-background font-sans text-fg",
						isTestnet ? APP_HEADER_PLUS_BANNER_OFFSET_CLASS : APP_HEADER_OFFSET_CLASS,
					)}
				>
					<TestnetBanner />
					<TopNav />
					<TradingAccessNotice className="mx-auto mt-3 w-[calc(100%-1.5rem)] max-w-3xl" />
					{children}
				</div>
			)}
			<Suspense fallback={null}>
				<GlobalModals />
			</Suspense>
		</>
	);
}
