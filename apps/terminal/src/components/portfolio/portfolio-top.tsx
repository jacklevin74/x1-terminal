import { cn } from "@/lib/cn";
import { pnlClass, signedUsd, usd } from "@/lib/portfolio/format";
import { type PortfolioData, RANGES, rangeStats, SERIES, seriesFor } from "@/lib/portfolio/model";
import { ConnectButton } from "./connect-button";
import { type ChartState, Dropdown, TextToggle } from "./controls";
import { CountUp } from "./count-up";
import { Actions } from "./parts";
import { PortfolioChart } from "./portfolio-chart";

interface SummaryProps {
	c: ChartState;
	data: PortfolioData;
	mobile?: boolean;
	readOnly?: boolean;
	connected?: boolean;
}

function Summary({ c, data, mobile, readOnly, connected = true }: SummaryProps) {
	const stats = rangeStats(data.history, c.range);
	const { account, loading } = data;
	return (
		<section className={cn("flex flex-col justify-between rounded-8 bg-surface", mobile ? "p-4" : "p-6")}>
			<div className="flex flex-col gap-2">
				<span className="text-xs text-fg-muted">Account value</span>
				{loading.summary ? (
					<span className="h-9 w-48 animate-pulse rounded-4 bg-control motion-reduce:animate-none" />
				) : (
					<CountUp
						value={account.value}
						format={usd}
						className="text-2xl leading-none font-semibold tracking-tight tabular-nums"
					/>
				)}
				<span className={cn("text-xs tabular-nums", pnlClass(stats.pnl))}>
					{loading.chart ? "-" : signedUsd(stats.pnl)}{" "}
					<span className="font-sans text-fg-muted">{RANGES.find((r) => r.id === c.range)?.long}</span>
				</span>
			</div>
			<dl className="mt-6 flex flex-col gap-2 text-xs tabular-nums">
				<div className="flex justify-between">
					<dt className="font-sans text-fg-muted">Perps</dt>
					<dd>{loading.summary ? "-" : usd(account.perpEquity)}</dd>
				</div>
				<div className="flex justify-between">
					<dt className="font-sans text-fg-muted">Spot</dt>
					<dd>{loading.summary ? "-" : usd(account.spotEquity)}</dd>
				</div>
				<div className="flex justify-between">
					<dt className="font-sans text-fg-muted">Withdrawable</dt>
					<dd>{loading.summary ? "-" : usd(account.withdrawable)}</dd>
				</div>
			</dl>
			{!connected && <ConnectButton className="mt-6" />}
			{connected && !readOnly && <Actions size={mobile ? "md" : "sm"} className="mt-6" />}
		</section>
	);
}

interface ChartProps {
	c: ChartState;
	data: PortfolioData;
	height: number;
	mobile?: boolean;
	connected?: boolean;
}

function ChartCard({ c, data, height, mobile, connected = true }: ChartProps) {
	return (
		<section className={cn("relative flex flex-col overflow-hidden rounded-8 bg-surface", mobile ? "p-4" : "p-6")}>
			<div className="flex items-center justify-between">
				<TextToggle items={SERIES} value={c.series} onChange={c.setSeries} />
				<Dropdown items={RANGES.map((r) => ({ id: r.id, label: r.long }))} value={c.range} onChange={c.setRange} />
			</div>
			<div className={mobile ? "mt-4" : "mt-6"}>
				<PortfolioChart
					points={seriesFor(data.history, c.series, c.range)}
					series={c.series}
					range={c.range}
					height={height}
					loading={data.loading.chart}
					emptyText={connected ? undefined : "Connect a wallet to see your portfolio."}
				/>
			</div>
		</section>
	);
}

interface Props {
	c: ChartState;
	data: PortfolioData;
	mobile?: boolean;
	readOnly?: boolean;
	connected?: boolean;
}

export function PortfolioTop({ c, data, mobile, readOnly, connected = true }: Props) {
	if (mobile)
		return (
			<div className="mt-4 flex flex-col gap-0.5 px-4">
				<Summary c={c} data={data} mobile readOnly={readOnly} connected={connected} />
				<ChartCard c={c} data={data} height={180} mobile connected={connected} />
			</div>
		);
	return (
		<div className="mt-5 grid grid-cols-[340px_minmax(0,1fr)] gap-0.5">
			<Summary c={c} data={data} readOnly={readOnly} connected={connected} />
			<ChartCard c={c} data={data} height={176} connected={connected} />
		</div>
	);
}
