import { Button } from "@hypeterminal/ui";
import { useLingui } from "@lingui/react/macro";
import { SpinnerGapIcon } from "@phosphor-icons/react";
import type { ComponentProps, ReactNode } from "react";
import { useTradingAccess } from "@/hooks/use-trading-access";
import { useTradingGuard } from "@/lib/hyperliquid";

type ButtonProps = ComponentProps<typeof Button>;

interface Props extends Omit<ButtonProps, "onClick"> {
	onClick: () => void | Promise<void>;
	children: ReactNode;
}

function useLabel(isEnabling: boolean, showEnableTrading: boolean, children: ReactNode) {
	const { t } = useLingui();
	if (isEnabling) {
		return (
			<>
				<SpinnerGapIcon className="size-3 animate-spin" />
				{t`Enabling`}
			</>
		);
	}
	if (showEnableTrading) return t`Enable Trading`;
	return children;
}

export function TradingActionButton({
	onClick,
	children,
	disabled,
	className,
	variant = "filled",
	intent = "neutral",
	...buttonProps
}: Props) {
	const { isReady, isEnabling, needsTrading, guardAction } = useTradingGuard();
	const { canTrade, blockedLabel, blockedMessage } = useTradingAccess();

	function runGuardedAction() {
		guardAction(onClick);
	}

	const showEnableTrading = canTrade && needsTrading && !isEnabling;

	const label = useLabel(isEnabling, showEnableTrading, blockedLabel ?? children);
	return (
		<div className="flex flex-col items-end gap-1">
			<Button
				{...buttonProps}
				variant={showEnableTrading ? "filled" : variant}
				intent={showEnableTrading ? "brand" : intent}
				onClick={runGuardedAction}
				title={blockedMessage}
				disabled={!canTrade || disabled || isEnabling || (!isReady && !needsTrading)}
				className={className}
			>
				{label}
			</Button>
		</div>
	);
}
