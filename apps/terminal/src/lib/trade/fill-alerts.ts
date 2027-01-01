import Big from "big.js";
import type { HistoryFill } from "@/lib/trade/fill-history";
import type { Side } from "@/lib/trade/types";

export interface FillAlert {
	oid: number;
	coin: string;
	side: Side;
	size: string;
	price: string;
	crossed: boolean;
}

export function getFillAlerts(fills: readonly HistoryFill[], known: ReadonlySet<number>): FillAlert[] {
	const fresh = fills.filter((fill) => !known.has(fill.tid));
	return [...new Set(fresh.map((fill) => fill.oid))].flatMap((oid) => {
		const parts = fresh.filter((fill) => fill.oid === oid);
		const [first] = parts;
		if (!first) return [];
		const size = parts.reduce((sum, fill) => sum.plus(fill.sz), Big(0));
		if (size.lte(0)) return [];
		const value = parts.reduce((sum, fill) => sum.plus(Big(fill.sz).times(fill.px)), Big(0));
		return [
			{
				oid,
				coin: first.coin,
				side: first.side === "B" ? "buy" : "sell",
				size: size.toString(),
				price: value.div(size).toString(),
				crossed: parts.some((fill) => fill.crossed),
			},
		];
	});
}
