import Big from "big.js";
import { type Numeric, toBig } from "./numbers";
import type { RawBookLevel } from "./orderbook";

export interface SlippageEstimate {
	percent: number;
	exceedsBook: boolean;
}

export function getEstimatedSlippage(
	levels: readonly RawBookLevel[] | undefined,
	size: Numeric,
	mid: Numeric,
): SlippageEstimate | null {
	const target = toBig(size);
	const reference = toBig(mid);
	if (!levels?.length || !target?.gt(0) || !reference?.gt(0)) return null;

	let remaining = target;
	let notional = Big(0);
	for (const level of levels) {
		const filled = remaining.lt(level.sz) ? remaining : Big(level.sz);
		notional = notional.plus(filled.times(level.px));
		remaining = remaining.minus(filled);
		if (remaining.lte(0)) break;
	}

	const filledSize = target.minus(remaining);
	if (filledSize.lte(0)) return null;
	const average = notional.div(filledSize);
	return {
		percent: average.minus(reference).abs().div(reference).times(100).toNumber(),
		exceedsBook: remaining.gt(0),
	};
}
