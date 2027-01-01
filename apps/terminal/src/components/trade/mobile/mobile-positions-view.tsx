import { Button, Tabs, TabsContent, TabsList, TabsTrigger } from "@hypeterminal/ui";
import { useLingui } from "@lingui/react/macro";
import { useRef, useState, useTransition } from "react";
import { Spinner } from "@/components/ui/spinner";
import { HL_ALL_DEXS } from "@/config/app";
import type { MobilePositionsTabValue } from "@/config/trade";
import { useTradingAccount } from "@/hooks/use-trading-account";
import { cn } from "@/lib/cn";
import { useSubscription, useUserPositions } from "@/lib/hyperliquid";
import { toNumber } from "@/lib/trade/numbers";
import { useGlobalSettingsActions, usePositionsActiveTab } from "@/stores/use-global-settings-store";
import { WalletModal } from "../components/wallet-modal";
import { MobileAccountView } from "./mobile-account-view";
import { MobileBalancesTab } from "./mobile-balances-tab";
import { MobileFundingTab } from "./mobile-funding-tab";
import { MobileHistoryTab } from "./mobile-history-tab";
import { MobileOrdersHistoryTab } from "./mobile-orders-history-tab";
import { MobileOrdersTab } from "./mobile-orders-tab";
import { MobilePositionsTab } from "./mobile-positions-tab";
import { MobileTwapTab } from "./mobile-twap-tab";

type TabValue = MobilePositionsTabValue;

interface Props {
	className?: string;
}

export function MobilePositionsView({ className }: Props) {
	const { t } = useLingui();
	const tabs = [
		{ value: "positions", label: t`Positions` },
		{ value: "orders", label: t`Orders` },
		{ value: "balances", label: t`Balances` },
		{ value: "account", label: t`Account` },
		{ value: "twap", label: t`TWAP` },
		{ value: "history", label: t`Trades` },
		{ value: "orders-history", label: t`Order Hist.` },
		{ value: "funding", label: t`Funding` },
	] as const;
	const activeTab = usePositionsActiveTab() as TabValue;
	const { setPositionsActiveTab } = useGlobalSettingsActions();
	const [isPending, startTransition] = useTransition();
	const viewRef = useRef<HTMLDivElement>(null);
	const { address, isConnected } = useTradingAccount();
	const { positions, isLoading: isLoadingState } = useUserPositions();

	const { data: ordersEvent, status: ordersStatus } = useSubscription(
		"openOrders",
		{ user: address ?? "0x0", dex: HL_ALL_DEXS },
		{ enabled: isConnected && !!address },
	);
	const openOrders = ordersEvent?.orders;
	const isLoadingOrders = ordersStatus === "subscribing" || ordersStatus === "idle";

	const positionsCount = isConnected
		? positions.reduce((count, entry) => {
				const size = toNumber(entry.szi);
				return size ? count + 1 : count;
			}, 0)
		: 0;

	const ordersCount = isConnected ? (openOrders?.length ?? 0) : 0;

	function handleTabChange(value: string) {
		startTransition(() => setPositionsActiveTab(value));
	}

	function showPanel() {
		const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
		viewRef.current?.scrollIntoView({ block: "start", behavior: reduceMotion ? "auto" : "smooth" });
	}

	function getTabCount(tabValue: TabValue): number | null {
		if (tabValue === "positions") return positionsCount;
		if (tabValue === "orders") return ordersCount;
		return null;
	}

	function isTabLoading(tabValue: TabValue): boolean {
		if (!isConnected) return false;
		if (tabValue === "positions") return isLoadingState;
		if (tabValue === "orders") return isLoadingOrders;
		return false;
	}

	const tabContentClass = cn("flex-1 min-h-0 flex flex-col pt-0", isPending && "opacity-70");

	return (
		<div ref={viewRef} className={cn("flex flex-col bg-canvas", className)}>
			<Tabs value={activeTab} onValueChange={handleTabChange} variant="underline" className="flex-1 flex flex-col">
				<div
					className={cn(
						"h-10 shrink-0 overflow-x-auto overflow-y-hidden border-b border-stroke-weak [scrollbar-width:none] [&::-webkit-scrollbar]:hidden",
						"mask-r-from-[calc(100%-1.5rem)] mask-r-to-100%",
					)}
				>
					<TabsList className="h-full w-max min-w-full border-b-0 pr-6 pl-3">
						{tabs.map((tab) => {
							const count = getTabCount(tab.value);
							const loading = isTabLoading(tab.value);

							return (
								<TabsTrigger key={tab.value} value={tab.value} onClick={showPanel} className="h-full py-0">
									{tab.label}
									{loading ? (
										<Spinner className="size-3 text-fg-muted" />
									) : typeof count === "number" && count > 0 ? (
										<span className="text-fg-muted tabular-nums">{count}</span>
									) : null}
								</TabsTrigger>
							);
						})}
					</TabsList>
				</div>
				<div className="flex-1 flex flex-col">
					{!isConnected ? (
						<EmptyState />
					) : (
						<>
							<TabsContent value="positions" className={tabContentClass}>
								<MobilePositionsTab />
							</TabsContent>
							<TabsContent value="orders" className={tabContentClass}>
								<MobileOrdersTab />
							</TabsContent>
							<TabsContent value="balances" className={tabContentClass}>
								<MobileBalancesTab />
							</TabsContent>
							<TabsContent value="account" className={tabContentClass}>
								<MobileAccountView />
							</TabsContent>
							<TabsContent value="twap" className={tabContentClass}>
								<MobileTwapTab />
							</TabsContent>
							<TabsContent value="history" className={tabContentClass}>
								<MobileHistoryTab />
							</TabsContent>
							<TabsContent value="orders-history" className={tabContentClass}>
								<MobileOrdersHistoryTab />
							</TabsContent>
							<TabsContent value="funding" className={tabContentClass}>
								<MobileFundingTab />
							</TabsContent>
						</>
					)}
				</div>
			</Tabs>
		</div>
	);
}

function EmptyState() {
	const { t } = useLingui();
	const [walletModalOpen, setWalletModalOpen] = useState(false);

	return (
		<>
			<div className="flex-1 flex flex-col items-center justify-center gap-3 px-3 py-6 text-center">
				<p className="text-xs text-fg-muted max-w-xs text-pretty">{t`Connect wallet to view positions`}</p>
				<Button variant="secondary" intent="neutral" size="sm" onClick={() => setWalletModalOpen(true)}>
					{t`Connect Wallet`}
				</Button>
			</div>
			<WalletModal open={walletModalOpen} onOpenChange={setWalletModalOpen} />
		</>
	);
}
