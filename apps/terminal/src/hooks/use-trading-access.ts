import { useLingui } from "@lingui/react/macro";
import { getTradingBlockMessage } from "@/lib/trading-access";
import { type JurisdictionStatus, useJurisdictionStatus } from "@/stores/use-jurisdiction-store";

interface TradingAccess {
	status: JurisdictionStatus;
	canTrade: boolean;
	blockedLabel: string | undefined;
	blockedMessage: string | undefined;
}

export function useTradingAccess(): TradingAccess {
	const { t } = useLingui();
	const status = useJurisdictionStatus();
	if (status === "allowed") return { status, canTrade: true, blockedLabel: undefined, blockedMessage: undefined };
	return {
		status,
		canTrade: false,
		blockedLabel: status === "checking" ? t`Checking availability…` : t`Trading unavailable`,
		blockedMessage: t(getTradingBlockMessage(status)),
	};
}
