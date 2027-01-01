import { Suspense } from "react";
import {
	APP_FOOTER_OFFSET_CLASS,
	APP_HEADER_OFFSET_CLASS,
	APP_HEADER_PLUS_BANNER_OFFSET_CLASS,
	MOBILE_BREAKPOINT_PX,
} from "@/config/layout";
import { TabTitleSync } from "@/hooks/use-document-title";
import { useIsMobile } from "@/hooks/use-mobile";
import { cn } from "@/lib/cn";
import { createLazyComponent } from "@/lib/lazy";
import { useIsTestnet } from "@/stores/use-global-settings-store";
import { FillAlerts } from "./fill-alerts";
import { TopNav } from "./header/top-nav";
import { MainWorkspace } from "./layout/main-workspace";
import { TestnetBanner } from "./testnet-banner";

const MobileTerminal = createLazyComponent(() => import("./mobile/mobile-terminal"), "MobileTerminal");

const GlobalModals = createLazyComponent(() => import("./components/global-modals"), "GlobalModals");
const FooterBar = createLazyComponent(() => import("./footer/footer-bar"), "FooterBar");

if (typeof window !== "undefined" && window.innerWidth < MOBILE_BREAKPOINT_PX) {
	MobileTerminal.preload?.();
}

export function TradeTerminalPage() {
	const isMobile = useIsMobile();
	const isTestnet = useIsTestnet();

	return (
		<>
			<TabTitleSync />
			<FillAlerts />
			{isMobile ? (
				<Suspense fallback={<MobileLoadingFallback />}>
					<MobileTerminal />
				</Suspense>
			) : (
				<div
					className={cn(
						"bg-background text-fg h-dvh w-full flex flex-col overflow-x-hidden overflow-y-auto font-sans",
						APP_FOOTER_OFFSET_CLASS,
						isTestnet ? APP_HEADER_PLUS_BANNER_OFFSET_CLASS : APP_HEADER_OFFSET_CLASS,
					)}
				>
					<TestnetBanner />
					<TopNav />
					<MainWorkspace />
					<Suspense fallback={null}>
						<FooterBar />
					</Suspense>
				</div>
			)}
			<Suspense fallback={null}>
				<GlobalModals />
			</Suspense>
		</>
	);
}

function MobileLoadingFallback() {
	return (
		<div className="h-dvh w-full flex flex-col bg-background text-fg font-sans overflow-hidden">
			<div className="pt-[env(safe-area-inset-top)] border-b border-stroke-weak">
				<div className="h-12 px-3 flex items-center justify-between">
					<div className="flex items-center gap-1.5">
						<div className="size-6 rounded-4 bg-surface animate-pulse" />
						<div className="h-3 w-20 rounded-4 bg-surface animate-pulse" />
					</div>
					<div className="flex items-center gap-2">
						<div className="size-8 rounded-8 bg-surface animate-pulse" />
						<div className="size-8 rounded-8 bg-surface animate-pulse" />
					</div>
				</div>
			</div>
			<div className="flex-1 min-h-0 p-3 space-y-3">
				<div className="h-5 w-32 rounded-4 bg-surface animate-pulse" />
				<div className="flex-1 h-48 rounded-8 bg-surface animate-pulse" />
				<div className="flex gap-3">
					<div className="h-4 w-16 rounded-4 bg-surface animate-pulse" />
					<div className="h-4 w-16 rounded-4 bg-surface animate-pulse" />
					<div className="h-4 w-16 rounded-4 bg-surface animate-pulse" />
				</div>
			</div>
			<div className="px-3 pt-2 pb-[calc(0.5rem+env(safe-area-inset-bottom))]">
				<div className="grid grid-cols-2 gap-2">
					<div className="h-11 rounded-8 bg-surface animate-pulse" />
					<div className="h-11 rounded-8 bg-surface animate-pulse" />
				</div>
			</div>
		</div>
	);
}
