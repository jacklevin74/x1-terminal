import { t } from "@lingui/core/macro";
import { ArrowUpRightIcon, InfoIcon } from "@phosphor-icons/react";
import { Link } from "@tanstack/react-router";
import X1TerminalLogo from "@/components/trade/header/x1-terminal-logo";
import { ADVANCED_ORDER_TYPES, type OrderType, SPOT_ALLOWED_TYPES } from "@/config/trade";
import { cn } from "@/lib/cn";
import { getAdvancedOrderTypeLabel, isAdvancedOrderType } from "@/lib/trade/order-types";

function guide(type: OrderType) {
	switch (type) {
		case "market":
			return {
				how: t`A market order takes the best prices available immediately. A buy starts at the lowest ask and a sell starts at the highest bid.`,
				example: t`You buy 3 units. There are 2 for sale at $100 and 1 at $103. If both prices are within your slippage limit, you pay $303 in total, or $101 per unit before fees.`,
				risk: t`The last trade is only a reference. The book can change before your order arrives. Any amount that cannot fill within your slippage limit is canceled.`,
			};
		case "limit":
			return {
				how: t`Set the most you will pay to buy or the least you will accept to sell. The order can fill immediately if a matching price is already available.`,
				example: t`You place a buy limit at $98 while sellers are asking $100. With GTC selected, the order waits. If a seller offers 1 unit at $98 and you are first in line, you buy that unit and the remaining quantity stays open.`,
				risk: t`GTC keeps the unfilled quantity open until filled or canceled. IOC cancels whatever cannot fill immediately. Post Only cancels an order that would match immediately.`,
			};
		case "chase":
			return {
				how: t`Chase moves a Post Only limit order with the best bid or ask. It tries to improve the price by one tick when there is room between them. Set a maximum buy price or a minimum sell price.`,
				example: t`You set a buy cap of $101. With a $100 bid, a $100.05 ask and a $0.01 tick, Chase bids $100.01. If the best bid rises to $102, your order stays at or below $101.`,
				risk: t`The market can move past your bound without filling your order. Each price change can put you behind other orders already waiting at that price.`,
			};
		case "scale":
			return {
				how: t`Split a total size across 2 to 20 limit orders. X1 spaces the prices evenly between your start and end prices and divides the size equally, subject to rounding.`,
				example: t`You buy 3 units over 3 levels from $100 to $96. X1 submits a buy for 1 unit at each of $100, $98 and $96. If all three fill at those prices, the average is $98 before fees.`,
				risk: t`Each level fills independently. If only the $100 order fills, you hold 1 unit and the other orders can still fill later.`,
			};
		case "stopLimit":
			return {
				how: t`A sell stop activates when the mark price falls to your trigger. A buy stop activates when it rises to your trigger. At that point, a limit order sets the worst price you will accept.`,
				example: t`With the mark at $100, you set a sell stop at $95 and a limit of $94. At the trigger, the exchange submits a sell order that can fill at $94 or higher.`,
				risk: t`If the best bid drops straight to $92, the order cannot sell there. Your position can remain open even after the stop triggers.`,
			};
		case "stopMarket":
			return {
				how: t`A sell stop sends a market order when the mark price falls to your trigger. A buy stop sends one when the mark rises to your trigger.`,
				example: t`You are short with the mark at $100. You set a buy stop at $105. When the mark reaches $105, the order may buy at $105.20 if that is the best available ask.`,
				risk: t`The trigger starts execution. Fast moves or thin liquidity can lead to a worse fill price or a partial fill.`,
			};
		case "takeProfitLimit":
			return {
				how: t`A sell Take Limit submits a limit order when the mark price rises to your target. A buy Take Limit submits one when the mark falls to your target.`,
				example: t`You are long with the mark at $100. Set a sell target of $110 and a limit of $109.50. When the mark reaches $110, the order can sell at $109.50 or higher.`,
				risk: t`The mark can reach your target while buyers are bidding below your limit. The position stays open until a trade actually fills.`,
			};
		case "takeProfitMarket":
			return {
				how: t`A sell Take Market sends a market order when the mark price rises to your target. A buy Take Market sends one when the mark falls to your target.`,
				example: t`You are short with the mark at $100. You set a buy target at $90. When the mark reaches $90, the exchange tries to buy at the available asks, which might start at $90.15.`,
				risk: t`The execution price can differ from your target. A partial fill leaves some of the position open.`,
			};
		case "trailingStop":
			return {
				how: t`Choose a fixed distance or percentage. A sell stop follows the highest mark price observed and only moves up. A buy stop follows the lowest mark and only moves down. A reversal to the confirmed trigger sends a market order.`,
				example: t`With a $5 trail on a long position, a $100 mark sets a sell stop at $95. If the mark climbs to $112 and the update succeeds, the stop rises to $107. It stays there as the mark falls to $109.`,
				risk: t`A fast reversal can outrun an update. Only the last trigger confirmed by the exchange is active, and the fill price can differ from it.`,
			};
		case "twap":
			return {
				how: t`Time-weighted average price (TWAP) spreads a trade over a period you choose, from 5 minutes to 24 hours. The exchange attempts smaller trades roughly every 30 seconds. Randomize varies the size of each slice.`,
				example: t`For a 6-unit order over 30 minutes, the schedule targets about 60 trades of 0.1 units each with Randomize off.`,
				risk: t`Thin liquidity can leave some of the order unfilled. Canceling a TWAP stops future slices and preserves trades that already filled.`,
			};
	}
}

function label(type: OrderType) {
	if (type === "market") return t`Market`;
	if (type === "limit") return t`Limit`;
	return getAdvancedOrderTypeLabel(type);
}

const types: OrderType[] = ["market", "limit", ...ADVANCED_ORDER_TYPES];

export function OrderGuide({ type }: { type: OrderType }) {
	const { how, example, risk } = guide(type);
	const spot = !isAdvancedOrderType(type) || SPOT_ALLOWED_TYPES.includes(type);
	const tracked = type === "chase" || type === "trailingStop";
	return (
		<div className="min-h-dvh bg-background text-fg">
			<header className="border-b border-stroke-weak bg-surface">
				<div className="mx-auto flex max-w-5xl items-center gap-5 px-5 py-5">
					<a href="/">
						<X1TerminalLogo />
					</a>
					<span className="border-l border-stroke-weak pl-5 text-sm text-fg-muted">{t`Order types`}</span>
				</div>
			</header>
			<main className="mx-auto grid max-w-5xl gap-7 px-5 py-6 md:grid-cols-[12rem_1fr] md:gap-14 md:py-14">
				<nav aria-label={t`Order types`} className="flex flex-wrap gap-1 self-start text-sm md:flex-col">
					{types.map((key) => (
						<Link
							key={key}
							to="/learn/orders"
							search={{ type: key }}
							activeOptions={{ exact: true }}
							aria-current={type === key ? "page" : undefined}
							className={cn(
								"rounded-8 px-3 py-2 hover:bg-control hover:text-fg",
								type === key ? "bg-control font-medium text-market-up" : "text-fg-muted",
							)}
						>
							{label(key)}
						</Link>
					))}
				</nav>
				<article className="max-w-2xl space-y-7 leading-7 text-fg-secondary">
					<div>
						<p className="mb-2 text-sm text-market-up">{spot ? t`Spot and perpetuals` : t`Perpetuals only`}</p>
						<h1 className="mb-4 text-4xl font-semibold tracking-tight text-fg">{label(type)}</h1>
						<p>{how}</p>
					</div>
					<section className="rounded-12 border border-stroke-weak bg-surface p-5">
						<h2 className="mb-2 font-medium text-fg">{t`Example`}</h2>
						<p>{example}</p>
					</section>
					<section className="space-y-2">
						<h2 className="text-xl font-medium text-fg">{t`What to watch for`}</h2>
						<p>{risk}</p>
						{!spot && (
							<p>{t`If you only want to close part or all of a position, select Reduce Only. This prevents the order from opening a position in the opposite direction.`}</p>
						)}
					</section>
					{tracked && (
						<aside className="flex gap-3 rounded-12 bg-control p-4 text-sm leading-6">
							<InfoIcon size={20} className="mt-0.5 shrink-0 text-market-up" />
							<p>{t`Keep the original ticket open and connected. X1 updates this order in your browser. Leaving the ticket or choosing “Stop updating and keep order” stops tracking. The last confirmed order can still fill. Check Open Orders to cancel it.`}</p>
						</aside>
					)}
					<footer className="border-t border-stroke-weak pt-4">
						<a
							className="inline-flex items-center gap-1 text-sm text-fg-muted hover:text-fg"
							href="https://hyperliquid.gitbook.io/hyperliquid-docs/trading/order-types"
							target="_blank"
							rel="noopener noreferrer"
						>
							{t`Hyperliquid order reference`}
							<ArrowUpRightIcon aria-hidden="true" />
						</a>
					</footer>
				</article>
			</main>
		</div>
	);
}
