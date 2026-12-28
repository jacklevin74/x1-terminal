import { useLingui } from "@lingui/react/macro";
import { cn } from "@/lib/cn";
import { toggleChartMarks, useChartMarksStore } from "@/stores/use-chart-marks-store";

interface Props {
	className?: string;
}

export function ChartMarksToggle({ className }: Props) {
	const { t } = useLingui();
	const hidden = useChartMarksStore((state) => state.hidden);
	const shown = !hidden;

	return (
		<button
			type="button"
			role="switch"
			aria-checked={shown}
			aria-label={t`Buy and sell marks`}
			title={shown ? t`Hide buy and sell marks` : t`Show buy and sell marks`}
			onClick={toggleChartMarks}
			className={cn(
				"inline-flex h-6 shrink-0 items-center gap-1.5 px-1 text-xs transition-colors max-md:h-8",
				shown ? "text-fg" : "text-fg-muted hover:text-fg",
				className,
			)}
		>
			<svg width="18" height="18" viewBox="0 0 18 18" fill="none" aria-hidden="true">
				<circle cx="9" cy="9" r="6.75" stroke="currentColor" strokeWidth="1.5" />
				<text x="9" y="12.2" textAnchor="middle" fontSize="8.5" fontWeight="700" fill="currentColor">
					B
				</text>
				{hidden && <line x1="3" y1="15" x2="15" y2="3" stroke="currentColor" strokeWidth="1.5" />}
			</svg>
			<span className="max-md:hidden">{t`Buys/Sells`}</span>
		</button>
	);
}
