import { useLingui } from "@lingui/react/macro";
import { cn } from "@/lib/cn";
import { formatPercent } from "@/lib/format";
import { getValueColorClass } from "@/lib/ui/value-color";

interface Props {
	rate: number;
}

export function FundingOutlook({ rate }: Props) {
	const { t } = useLingui();
	const rows = [
		{ label: t`7 days`, rate: rate * 24 * 7 },
		{ label: t`30 days`, rate: rate * 24 * 30 },
		{ label: t`1 year`, rate: rate * 24 * 365 },
	];

	return (
		<div className="min-w-36 space-y-1">
			{rows.map((row) => (
				<div key={row.label} className="flex items-center justify-between gap-4">
					<span className="text-xs text-fg-muted">{row.label}</span>
					<span className={cn("text-xs tabular-nums", getValueColorClass(row.rate))}>
						{formatPercent(row.rate, { signDisplay: "exceptZero" })}
					</span>
				</div>
			))}
		</div>
	);
}
