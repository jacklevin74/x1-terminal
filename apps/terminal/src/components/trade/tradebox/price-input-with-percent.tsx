import { Button } from "@hypeterminal/ui";
import { useLingui } from "@lingui/react/macro";
import { useState } from "react";
import { NumberInput } from "@/components/ui/number-input";
import { cn } from "@/lib/cn";
import { formatPercent, formatUSD } from "@/lib/format";
import { isPositive, toNumber } from "@/lib/trade/numbers";
import { getSignedDistance, getTargetAmount, getTargetPrice, type TargetUnit } from "@/lib/trade/tpsl";
import type { Side } from "@/lib/trade/types";
import { getValueColorClass } from "@/lib/ui/value-color";

interface Props {
	type: "tp" | "sl";
	value: string;
	onChange: (value: string) => void;
	invalidAmount: string | null;
	onInvalidAmount: (amount: string) => void;
	percentOptions: readonly number[];
	onPercentClick: (percent: number) => void;
	pnlValue: number | null;
	error?: string | null;
	disabled?: boolean;
	referencePrice: number;
	side: Side;
	size: number;
	priceDecimals: number;
	unit: TargetUnit;
	onUnitChange: (unit: TargetUnit) => void;
}

export function PriceInputWithPercent({
	type,
	value,
	onChange,
	invalidAmount,
	onInvalidAmount,
	percentOptions,
	onPercentClick,
	pnlValue,
	error,
	disabled,
	referencePrice,
	side,
	size,
	priceDecimals,
	unit: preferredUnit,
	onUnitChange,
}: Props) {
	const { t } = useLingui();
	const [draft, setDraft] = useState<string | null>(null);
	const hasReference = isPositive(referencePrice);
	const hasSize = isPositive(size);
	const unit = hasSize ? preferredUnit : "percent";
	const target = { type, unit, referencePrice, side, size };
	const distance = getSignedDistance(toNumber(value), referencePrice, pnlValue);
	const amountLabel = type === "tp" ? t`Gain` : t`Loss`;
	const invalidMessage = type === "tp" ? t`Enter a valid TP` : t`Enter a valid SL`;
	const hasInvalidAmount = invalidAmount !== null;
	const errorMessage = hasInvalidAmount ? invalidMessage : error;

	function applyAmount(amount: string, amountUnit: TargetUnit) {
		const isCleared = amount.trim() === "";
		const price = getTargetPrice({ ...target, unit: amountUnit, amount, decimals: priceDecimals });
		if (price === null && !isCleared) {
			setDraft(null);
			onInvalidAmount(amount);
			return;
		}
		setDraft(amount);
		onChange(price ?? "");
	}

	function toggleUnit() {
		const nextUnit = unit === "percent" ? "usd" : "percent";
		setDraft(null);
		onUnitChange(nextUnit);
		if (hasInvalidAmount) applyAmount(invalidAmount, nextUnit);
	}

	return (
		<div className="@container flex min-w-0 flex-col gap-1">
			<div className="grid gap-2 @2xs:grid-cols-2">
				<NumberInput
					inlineLabel={type === "tp" ? t`TP Price` : t`SL Price`}
					placeholder={t`Price`}
					value={value}
					onChange={(e) => onChange(e.target.value)}
					invalid={!!error && !hasInvalidAmount}
					disabled={disabled}
				/>
				<NumberInput
					inlineLabel={amountLabel}
					placeholder="0"
					value={invalidAmount ?? draft ?? getTargetAmount(target, value)}
					onChange={(e) => applyAmount(e.target.value, unit)}
					onBlur={() => setDraft(null)}
					maxAllowedDecimals={2}
					invalid={hasInvalidAmount}
					suffix={unit === "percent" ? "%" : "$"}
					onSuffixClick={hasSize ? toggleUnit : undefined}
					suffixAriaLabel={unit === "percent" ? t`Switch to dollars` : t`Switch to percent`}
					disabled={disabled || !hasReference}
				/>
			</div>
			{errorMessage && <p className="text-xs text-market-down">{errorMessage}</p>}
			<div className="flex min-h-5 min-w-0 flex-wrap items-center gap-1">
				{pnlValue !== null && (
					<span className={cn("text-xs tabular-nums", getValueColorClass(pnlValue))}>
						{unit === "percent"
							? formatUSD(pnlValue, { signDisplay: "exceptZero" })
							: formatPercent(distance, { signDisplay: "exceptZero" })}
					</span>
				)}
				<div className="ml-auto flex shrink-0 items-center gap-1">
					{percentOptions.map((p) => (
						<Button
							key={p}
							variant="secondary"
							intent="neutral"
							size="xxs"
							onClick={() => onPercentClick(p)}
							disabled={disabled || !hasReference}
							aria-label={t`Set to ${p}%`}
							className="tabular-nums"
						>
							{p}%
						</Button>
					))}
				</div>
			</div>
		</div>
	);
}
