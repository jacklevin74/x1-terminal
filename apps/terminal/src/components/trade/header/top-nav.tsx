import { Button, ButtonIcon, Dropdown } from "@hypeterminal/ui";
import { Trans, useLingui } from "@lingui/react/macro";
import { DownloadSimpleIcon, GearIcon } from "@phosphor-icons/react";
import { Link, useLocation } from "@tanstack/react-router";
import { Suspense } from "react";
import { useConnection } from "wagmi";
import { APP_BAR_BUTTON_HEIGHT_CLASS, APP_HEADER_HEIGHT_CLASS } from "@/config/layout";
import {
	getNavSection,
	PORTFOLIO_NAV_LABEL,
	PORTFOLIO_PATH,
	TOURNAMENT_NAV_LABEL,
	TOURNAMENT_PATH,
} from "@/config/nav";
import { cn } from "@/lib/cn";
import { createLazyComponent } from "@/lib/lazy";
import { useDepositModalActions, useSettingsDialogActions } from "@/stores/use-global-modal-store";
import { useIsTestnet } from "@/stores/use-global-settings-store";
import X1TerminalLogo from "./x1-terminal-logo";

const UserMenu = createLazyComponent(() => import("./user-menu"), "UserMenu");

const NAV_LINK_CLASS = "flex h-12 items-center font-display text-sm font-medium transition-colors duration-150";

export function TopNav() {
	const { t } = useLingui();
	const { open: openDepositModal } = useDepositModalActions();
	const { open: openSettingsDialog } = useSettingsDialogActions();
	const { isConnected } = useConnection();
	const isTestnet = useIsTestnet();
	const pathname = useLocation().pathname;
	const section = getNavSection(pathname);
	const onTournament = section === "tournament";
	const onPortfolio = section === "portfolio";
	const onTrade = section === "trade";

	return (
		<header
			className={cn(
				APP_HEADER_HEIGHT_CLASS,
				"fixed left-0 right-0 z-40 flex items-center justify-between border-b border-stroke-weak bg-canvas px-4",
				isTestnet ? "top-8" : "top-0",
			)}
		>
			<div className="flex min-w-0 items-center gap-6">
				<X1TerminalLogo />
				<nav className="hidden items-center gap-7 lg:flex">
					<Link
						to="/"
						aria-current={onTrade ? "page" : undefined}
						className={cn(NAV_LINK_CLASS, onTrade ? "text-fg" : "text-fg-muted hover:text-fg")}
					>
						<Trans>Trade</Trans>
					</Link>
					<Link
						to={TOURNAMENT_PATH}
						aria-current={onTournament ? "page" : undefined}
						className={cn(NAV_LINK_CLASS, onTournament ? "text-fg" : "text-fg-muted hover:text-fg")}
					>
						{TOURNAMENT_NAV_LABEL}
					</Link>
					<Link
						to={PORTFOLIO_PATH}
						aria-current={onPortfolio ? "page" : undefined}
						className={cn(NAV_LINK_CLASS, onPortfolio ? "text-fg" : "text-fg-muted hover:text-fg")}
					>
						{PORTFOLIO_NAV_LABEL}
					</Link>
				</nav>
			</div>

			<div className="flex shrink-0 items-center gap-2">
				{isConnected && (
					<div className="flex items-center gap-px">
						<Button
							variant="secondary"
							intent="neutral"
							size="sm"
							onClick={() => openDepositModal("deposit")}
							iconLeft={<DownloadSimpleIcon className="size-4" />}
							className={cn(APP_BAR_BUTTON_HEIGHT_CLASS, "rounded-r-none")}
						>
							<Trans>Deposit</Trans>
						</Button>
						<Dropdown
							align="end"
							size="sm"
							triggerAriaLabel={t`More deposit options`}
							trigger={<span className="sr-only">{t`More deposit options`}</span>}
							triggerClassName="h-8 max-md:h-8 rounded-l-none px-2"
							items={[
								{ label: t`Deposit from wallet`, onSelect: () => openDepositModal("wallet") },
								{ label: t`Deposit USDC from Arbitrum`, onSelect: () => openDepositModal("usdc") },
								{ label: t`Bridge from other chains`, onSelect: () => openDepositModal("bridge") },
							]}
						/>
					</div>
				)}
				<Suspense fallback={<UserMenuSkeleton connected={isConnected} />}>
					<UserMenu />
				</Suspense>
				<ButtonIcon variant="ghost" intent="neutral" size="sm" onClick={openSettingsDialog} aria-label={t`Settings`}>
					<GearIcon className="size-4" />
				</ButtonIcon>
			</div>
		</header>
	);
}

function UserMenuSkeleton({ connected }: { connected: boolean }) {
	return (
		<div
			className={cn(
				"shrink-0 animate-pulse rounded-8 bg-control",
				connected ? cn(APP_BAR_BUTTON_HEIGHT_CLASS, "w-32") : "h-7 w-18 max-md:h-8",
			)}
		/>
	);
}
