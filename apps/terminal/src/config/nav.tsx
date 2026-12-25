import { Trans } from "@lingui/react/macro";
import type { ReactNode } from "react";

export type ScopeNavKey = "all" | "perp" | "spot" | "builders-perp";

export interface ScopeNavItem {
	scope: ScopeNavKey;
	label: ReactNode;
	to: string;
	activeClass: string;
	accentClass: string;
}

export const SCOPE_NAV_ITEMS: readonly ScopeNavItem[] = [
	{
		scope: "all",
		label: <Trans>All</Trans>,
		to: "/",
		activeClass: "text-fg",
		accentClass: "bg-fg-muted",
	},
	{
		scope: "perp",
		label: <Trans>Perp</Trans>,
		to: "/perp",
		activeClass: "text-fg",
		accentClass: "bg-scope-perp",
	},
	{
		scope: "spot",
		label: <Trans>Spot</Trans>,
		to: "/spot",
		activeClass: "text-fg",
		accentClass: "bg-scope-spot",
	},
	{
		scope: "builders-perp",
		label: <Trans>Builders</Trans>,
		to: "/builders-perp",
		activeClass: "text-fg",
		accentClass: "bg-scope-builders",
	},
] as const;

export const TOURNAMENT_PATH = "/tournament";

export const TOURNAMENT_NAV_LABEL = <Trans>Tournament</Trans>;

export const PORTFOLIO_PATH = "/portfolio";

export const PORTFOLIO_NAV_LABEL = <Trans>Portfolio</Trans>;

export type NavSection = "trade" | "tournament" | "portfolio";

const TRADE_ROOTS = ["perp", "spot", "builders-perp"];

export function getNavSection(pathname: string): NavSection | null {
	const first = pathname.split("/").filter(Boolean)[0];
	if (first === undefined || TRADE_ROOTS.includes(first)) return "trade";
	if (`/${first}` === TOURNAMENT_PATH) return "tournament";
	if (pathname === PORTFOLIO_PATH) return "portfolio";
	return null;
}
