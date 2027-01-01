import { Button } from "@hypeterminal/ui";
import { useLingui } from "@lingui/react/macro";
import { WarningIcon } from "@phosphor-icons/react";
import { useTradingAccess } from "@/hooks/use-trading-access";
import { cn } from "@/lib/cn";
import { startJurisdictionCheck } from "@/lib/trading-access";
import { DbIpAttribution } from "./db-ip-attribution";

interface Props {
	className?: string;
}

export function TradingAccessNotice({ className }: Props) {
	const { t } = useLingui();
	const { status, blockedMessage } = useTradingAccess();
	if (status === "allowed" || status === "checking") return null;

	return (
		<section
			aria-label={t`Trading availability`}
			data-trading-access={status}
			className={cn("flex items-start gap-2 rounded-8 bg-warning-soft p-3 text-xs", className)}
		>
			<WarningIcon className="mt-0.5 size-3.5 shrink-0 text-warning" aria-hidden />
			<div className="flex min-w-0 flex-1 flex-col items-start gap-2">
				<output className="flex flex-col gap-1">
					<span className="font-medium text-warning">
						{status === "restricted" ? t`Trading unavailable in your jurisdiction` : t`Location check unavailable`}
					</span>
					<span className="text-fg-secondary text-pretty">{blockedMessage}</span>
				</output>
				{status === "unavailable" && (
					<Button variant="secondary" intent="neutral" size="sm" onClick={() => startJurisdictionCheck()}>
						{t`Try again`}
					</Button>
				)}
				<DbIpAttribution className="text-xs underline" />
			</div>
		</section>
	);
}
