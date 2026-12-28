import { useOrderbookSubscription } from "@hypeterminal/hl-react";
import { Button } from "@hypeterminal/ui";
import { useLingui } from "@lingui/react/macro";
import { useCallback, useEffect, useRef, useState } from "react";
import { HL_ALL_DEXS } from "@/config/app";
import { formatSizeForOrder } from "@/domain/trade/orders";
import { useExchange, useSubscription } from "@/lib/hyperliquid";
import { assertAmendmentAccepted } from "@/lib/trade/amend-order";
import {
	chasePrice,
	type TrackingMode,
	type TrackingSettings,
	trackingOrder,
	trailingPrice,
} from "@/lib/trade/live-order";
import type { ButtonContent } from "@/lib/trade/types";

interface Props {
	mode: TrackingMode;
	coin: string;
	asset: number;
	szDecimals: number;
	spot: boolean;
	owner?: `0x${string}`;
	buy: boolean;
	mark: number;
	size: number;
	reduceOnly: boolean;
	button: ButtonContent;
}
interface Active {
	settings: TrackingSettings;
	price: number;
	cloid: `0x${string}`;
	size: string;
	reduceOnly: boolean;
}
function nextId(): `0x${string}` {
	return `0x${crypto.randomUUID().replaceAll("-", "")}`;
}

export function LiveOrderTicket({
	mode,
	coin,
	asset,
	szDecimals,
	spot,
	owner,
	buy,
	mark,
	size,
	reduceOnly,
	button,
}: Props) {
	const { t } = useLingui();
	const chase = mode === "chase";
	const [input, setInput] = useState("");
	const [percent, setPercent] = useState(false);
	const [active, setActive] = useState<Active | null>(null);
	const [message, setMessage] = useState("");
	const [pending, setPending] = useState(false);
	const locked = useRef(false);
	const { data: book } = useOrderbookSubscription({ coin, fast: true }, chase);
	const { data: open } = useSubscription(
		"openOrders",
		{ user: owner ?? "0x0", dex: HL_ALL_DEXS },
		{ enabled: !!owner },
	);
	const { mutateAsync: place } = useExchange("order");
	const { mutateAsync: modify } = useExchange("modify");
	const settings = active?.settings ?? {
		mode,
		buy,
		decimals: (spot ? 8 : 6) - szDecimals,
		distance: Number(input),
		percent,
		bound: Number(input),
	};
	const quote = chase
		? chasePrice(Number(book?.levels[0][0]?.px), Number(book?.levels[1][0]?.px), settings, active?.price)
		: trailingPrice(mark, settings, active?.price);
	const live = active && open?.orders.find((o) => o.cloid === active.cloid && o.coin === coin);
	const bestTrigger = useRef<number | null>(null);
	const latest = useRef({ quote, live, modify, mark, book });
	useEffect(() => {
		// Preserve a favorable move between amendment ticks, even while a request is in flight.
		if (!active) bestTrigger.current = null;
		else if (!chase && quote !== null) {
			const prior = bestTrigger.current ?? quote;
			bestTrigger.current = buy ? Math.min(prior, quote) : Math.max(prior, quote);
		}
		latest.current = { quote: bestTrigger.current ?? quote, live, modify, mark, book };
	});
	const stop = useCallback(() => {
		setActive(null);
		setMessage(t`Tracking ended. Check Open Orders for any remaining order.`);
	}, []);
	const failed = useCallback((error: unknown) => {
		setActive(null);
		setMessage(
			(error instanceof Error ? error.message : t`Order failed`) + " " + t`Check Open Orders before trying again.`,
		);
	}, []);
	async function start() {
		if (
			locked.current ||
			active ||
			!owner ||
			button.disabled ||
			!open ||
			!quote ||
			!(mark > 0) ||
			!Number.isFinite(mark) ||
			(spot && !chase)
		)
			return;
		if (chase && (!book || Math.abs(Date.now() - book.time) > 10000)) {
			setMessage(t`Waiting for a fresh order book.`);
			return;
		}
		const amount = formatSizeForOrder(size, szDecimals);
		if (!(Number(amount) > 0)) return;
		locked.current = true;
		setPending(true);
		setMessage("");
		try {
			const cloid = nextId();
			const result = await place({
				orders: [trackingOrder(settings, asset, amount, reduceOnly, quote, cloid)],
				grouping: "na",
			});
			assertAmendmentAccepted(result);
			setActive({ settings, price: quote, cloid, size: amount, reduceOnly });
		} catch (error) {
			failed(error);
		} finally {
			locked.current = false;
			setPending(false);
		}
	}
	useEffect(() => {
		if (!active) return;
		let disposed = false;
		const began = Date.now();
		let seen = false;
		const timer = setInterval(async () => {
			if (locked.current || disposed) return;
			const { quote, live, modify, mark, book } = latest.current;
			if (!live) {
				if (seen || Date.now() - began > 10000) stop();
				return;
			}
			seen = true;
			if (
				live.side !== (active.settings.buy ? "B" : "A") ||
				!!live.reduceOnly !== active.reduceOnly ||
				live.isTrigger === chase ||
				Number(chase ? live.limitPx : live.triggerPx) !== active.price ||
				!(Number(live.sz) > 0 && Number(live.sz) <= Number(active.size))
			) {
				stop();
				return;
			}
			if (!quote || quote === active.price) return;
			if (chase && (!book || Math.abs(Date.now() - book.time) > 10000)) return;
			if (!chase && (active.settings.buy ? mark >= quote : mark <= quote)) {
				setActive(null);
				setMessage(t`Price crossed the proposed trigger before the update. Check the last exchange stop immediately.`);
				return;
			}
			locked.current = true;
			setPending(true);
			try {
				const cloid = nextId();
				const order = trackingOrder(active.settings, asset, live.sz, active.reduceOnly, quote, cloid);
				const result = await modify({ oid: live.oid, order });
				assertAmendmentAccepted(result);
				if (!disposed) setActive({ ...active, price: quote, size: live.sz, cloid });
			} catch (error) {
				if (!disposed) failed(error);
			} finally {
				locked.current = false;
				if (!disposed) setPending(false);
			}
		}, 1000);
		return () => {
			disposed = true;
			clearInterval(timer);
		};
	}, [active, asset, chase, stop, failed]);
	const label = chase ? (buy ? t`Maximum buy price` : t`Minimum sell price`) : t`Trail distance`;
	return (
		<div className="flex flex-col gap-2 text-xs">
			<label className="flex items-center gap-2 rounded-lg bg-control px-3 py-2">
				{label}
				<input
					type="number"
					step="any"
					min="0"
					disabled={!!active || pending}
					value={input}
					onChange={(e) => setInput(e.target.value)}
					placeholder="0.00"
					className="min-w-0 flex-1 text-right tabular-nums"
				/>
				{!chase && (
					<select
						aria-label={t`Trail unit`}
						disabled={!!active || pending}
						className="bg-control"
						value={percent ? "percent" : "price"}
						onChange={(e) => {
							setPercent(e.target.value === "percent");
							setInput("");
						}}
					>
						<option value="price">{t`Price`}</option>
						<option value="percent">%</option>
					</select>
				)}
			</label>
			<p className="text-fg-muted">
				{chase
					? t`Post only. Follows the best bid or ask up to your price bound.`
					: t`A stop market order follows favorable mark price moves.`}{" "}
				{t`Updates run once per second while this ticket is open. Leaving the ticket stops updates. The last accepted order can still fill.`}
			</p>
			<output>
				{active ? (
					<span>
						{live ? t`Tracking` : t`Waiting for exchange confirmation`} · {live?.sz ?? active.size} @ {active.price}
					</span>
				) : (
					message || (quote ? (chase ? t`Initial limit: ${quote}` : t`Initial trigger: ${quote}`) : null)
				)}
			</output>
			{active ? (
				<Button disabled={pending} onClick={stop}>{t`Stop updating and keep order`}</Button>
			) : button.variant === "cyan" ? (
				<Button disabled={button.disabled} onClick={button.action}>
					{button.text}
				</Button>
			) : (
				<Button
					variant="filled"
					intent={buy ? "up" : "down"}
					disabled={pending || button.disabled || !quote || !open || !owner || !(mark > 0)}
					onClick={start}
				>
					{button.text}
				</Button>
			)}
		</div>
	);
}
