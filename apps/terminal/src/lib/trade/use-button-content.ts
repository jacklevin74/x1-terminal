import { useLingui } from "@lingui/react/macro";
import { ARBITRUM_CHAIN_ID } from "@/config/contracts";
import { useTradingAccess } from "@/hooks/use-trading-access";
import type { RegistrationStatus } from "@/lib/hyperliquid";
import type { ButtonContent, FormValidationResult, Side } from "@/lib/trade/types";

interface ButtonContentInput {
	reduceOnly?: boolean;
	isConnected: boolean;
	needsChainSwitch: boolean;
	isSwitchingChain: boolean;
	switchChain: (chainId: number) => void;
	availableBalance: number;
	validation: FormValidationResult;
	isAgentLoading: boolean;
	registerStatus: RegistrationStatus;
	canApprove: boolean;
	side: Side;
	sideLabel: string;
	isSubmitting: boolean;
	onConnectWallet: () => void;
	onDeposit: () => void;
	onRegister: () => void;
	onSubmit: () => void;
}

export function useButtonContent(input: ButtonContentInput): ButtonContent {
	const { t } = useLingui();
	const { blockedLabel } = useTradingAccess();
	function getRegisterText(isLoading: boolean, registerStatus: RegistrationStatus, canApprove: boolean): string {
		if (isLoading) return t`Loading...`;
		if (!canApprove) return t`Loading...`;
		if (registerStatus === "approving_fee" || registerStatus === "approving_agent") return t`Sign in wallet...`;
		if (registerStatus === "verifying") return t`Verifying...`;
		return t`Enable Trading`;
	}

	const isRegistering =
		input.registerStatus === "approving_fee" ||
		input.registerStatus === "approving_agent" ||
		input.registerStatus === "verifying";

	const registerText = getRegisterText(input.isAgentLoading, input.registerStatus, input.canApprove);

	if (!input.isConnected) {
		return {
			text: t`Connect Wallet`,
			action: input.onConnectWallet,
			disabled: false,
			variant: "cyan",
		};
	}
	if (blockedLabel) {
		return { text: blockedLabel, action: () => {}, disabled: true, variant: "cyan" };
	}
	if (input.needsChainSwitch) {
		return {
			text: input.isSwitchingChain ? t`Switching...` : t`Switch to Arbitrum`,
			action: () => input.switchChain(ARBITRUM_CHAIN_ID),
			disabled: input.isSwitchingChain,
			variant: "cyan",
		};
	}
	if (input.validation.needsApproval) {
		return {
			text: registerText,
			action: input.onRegister,
			disabled: isRegistering || !input.canApprove || input.isAgentLoading,
			variant: "cyan",
		};
	}
	if (input.availableBalance <= 0 && !input.reduceOnly) {
		return {
			text: t`Deposit`,
			action: input.onDeposit,
			disabled: false,
			variant: "cyan",
		};
	}
	return {
		text: input.validation.blockingError ?? t`Place ${input.sideLabel} Order`,
		action: input.onSubmit,
		disabled: !input.validation.canSubmit || input.isSubmitting,
		variant: input.side as "buy" | "sell",
	};
}

export type { ButtonContentInput };
