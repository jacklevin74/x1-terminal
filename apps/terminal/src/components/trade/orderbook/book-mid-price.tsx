import { useLingui } from "@lingui/react/macro";
import { useTickFlash } from "@/hooks/ui/use-tick-flash";
import { formatNumber } from "@/lib/format";

interface Props {
	price: number | undefined;
	decimals: number;
}

export function BookMidPrice({ price, decimals }: Props) {
	const { t } = useLingui();
	const priceRef = useTickFlash<HTMLSpanElement>(price, "");

	return (
		<span ref={priceRef} title={t`Mid price`} className="text-base font-medium tabular-nums text-fg">
			{formatNumber(price, { minimumFractionDigits: decimals, maximumFractionDigits: decimals + 1 })}
		</span>
	);
}
