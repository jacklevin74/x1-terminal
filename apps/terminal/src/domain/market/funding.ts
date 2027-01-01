import Big from "big.js";

const HOUR_MS = 3_600_000;

export interface FundingEntry {
	time: number;
	fundingRate: string;
}

export interface FundingPoint {
	time: number;
	rate: number;
	cumulative: number;
}

export function getFundingSeries(entries: readonly FundingEntry[], bucketHours: number): FundingPoint[] {
	const bucketMs = bucketHours * HOUR_MS;
	const buckets = new Map<number, Big>();
	for (const entry of entries) {
		const time = Math.floor(entry.time / bucketMs) * bucketMs;
		buckets.set(time, (buckets.get(time) ?? Big(0)).plus(entry.fundingRate));
	}
	let cumulative = Big(0);
	return [...buckets]
		.sort(([a], [b]) => a - b)
		.map(([time, rate]) => {
			cumulative = cumulative.plus(rate);
			return { time, rate: rate.toNumber(), cumulative: cumulative.toNumber() };
		});
}
