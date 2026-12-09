import { Trans } from "@lingui/react/macro";
import { ArrowSquareOutIcon, WalletIcon } from "@phosphor-icons/react";
import { useEffect, useState } from "react";
import { HL_ICON_URL, USDC_ICON_URL } from "@/config/bridge";
import { cn } from "@/lib/cn";
import type { BridgeToken } from "@/lib/lifi/use-balances";
import { coinIcon } from "@/lib/portfolio/format";
import { isSafeHttpUrl } from "@/lib/safe-url";

export function LiFiLogo({ className }: { className?: string }) {
	return (
		<svg
			xmlns="http://www.w3.org/2000/svg"
			viewBox="0 0 132 48"
			fill="none"
			className={className}
			role="img"
			aria-label="LI.FI"
		>
			<path
				fill="currentColor"
				d="m19.314 0 9.878 9.879a3 3 0 0 1 0 4.242L23.314 20l-4-4c-4.419-4.418-4.419-11.582 0-16Z"
			/>
			<path
				fill="currentColor"
				fillRule="evenodd"
				d="m19.314 48-16-16c-4.419-4.418-4.419-11.582 0-16l13.878 13.879a3 3 0 0 0 4.243 0L35.314 16c4.418 4.418 4.418 11.582 0 16l-16 16Z"
				clipRule="evenodd"
			/>
			<path
				fill="currentColor"
				d="M123.319 36s.034-21 0-22 .985-2 1.966-2h4.034v22c.035 1-.965 2-1.965 2h-4.035ZM99.32 14v22h6v-8h10c1 0 2-1 2-2v-4h-12v-4h12c1 0 2-1 2-2v-4h-18c-1 0-2 1-2 2Zm-9.998 18c0-1 1-2 2-2h2c1 0 2 1 2 2v2c0 1-1 2-2 2h-2c-1 0-2-1-2-2v-2Zm-10.001 4s.034-21 0-22 .985-2 1.966-2h4.034v22c.035 1-.965 2-1.965 2h-4.035ZM55.32 30V14c0-1 .87-2 2-2h4v18h14v4c0 1-1 2-2 2h-18v-6Z"
			/>
		</svg>
	);
}

export function PoweredByLiFi() {
	return (
		<a
			href="https://li.fi"
			target="_blank"
			rel="noopener noreferrer"
			className="flex min-h-6 items-center justify-center gap-1 text-fg-muted transition-colors hover:text-fg"
		>
			<span className="text-2xs uppercase tracking-micro">Powered by</span>
			<LiFiLogo className="h-3" />
		</a>
	);
}

interface IconProps {
	size?: "sm" | "md";
	ring?: string;
}

interface BadgeProps extends IconProps {
	src: string;
	alt: string;
	glyph?: boolean;
}

function ChainBadge({ src, alt, size = "md", ring = "ring-overlay", glyph = false }: BadgeProps) {
	return (
		<span
			className={cn(
				"absolute -right-0.5 -bottom-0.5 grid place-items-center overflow-hidden rounded-[26%] bg-background ring-[1.5px]",
				ring,
				size === "sm" ? "size-2" : "size-3",
			)}
		>
			<img src={src} alt={alt} className={glyph ? "size-[72%]" : "size-full"} />
		</span>
	);
}

const TOKEN_CIRCLE = "block overflow-hidden rounded-full bg-white";

export function HyperCoreUsdcIcon({ size = "md", ring }: IconProps) {
	return (
		<div className="relative shrink-0">
			<span className={cn(TOKEN_CIRCLE, size === "sm" ? "size-5" : "size-8")}>
				<img src={USDC_ICON_URL} alt="USDC" className="size-full" />
			</span>
			<ChainBadge src={HL_ICON_URL} alt="Hyperliquid" size={size} ring={ring} glyph />
		</div>
	);
}

export function BridgeWalletNotConnected() {
	return (
		<div className="flex flex-col items-center gap-4 py-8">
			<div className="flex size-12 items-center justify-center rounded-8 bg-control">
				<WalletIcon className="size-6 text-fg-muted" />
			</div>
			<div className="space-y-1 text-center">
				<p className="text-lg font-medium text-fg">
					<Trans>Wallet not connected</Trans>
				</p>
				<p className="text-xs text-fg-muted">
					<Trans>Connect your wallet to bridge funds</Trans>
				</p>
			</div>
		</div>
	);
}

export function TokenIcon({ token, size = "md", ring }: IconProps & { token: BridgeToken }) {
	const [failed, setFailed] = useState(0);
	const iconSize = size === "sm" ? "size-5" : "size-8";
	const sources = [token.logoURI, coinIcon(token.symbol.toUpperCase())].filter((src) => !!src);
	const src = sources[failed];
	return (
		<div className="relative shrink-0">
			{src ? (
				<span className={cn(TOKEN_CIRCLE, iconSize)}>
					<img
						key={src}
						src={src}
						alt={token.symbol}
						className="size-full object-contain"
						onError={() => setFailed(failed + 1)}
					/>
				</span>
			) : (
				<div
					className={cn(
						"flex items-center justify-center rounded-full bg-control-hover font-medium text-fg-secondary",
						iconSize,
						size === "sm" ? "text-2xs" : "text-sm",
					)}
				>
					{token.symbol.slice(0, 1).toUpperCase()}
				</div>
			)}
			{token.chainLogoURI ? (
				<ChainBadge src={token.chainLogoURI} alt={token.chainName} size={size} ring={ring} />
			) : null}
		</div>
	);
}

export function ExplorerLink({ href, children }: { href: string; children: React.ReactNode }) {
	if (!isSafeHttpUrl(href)) {
		return (
			<span className="inline-flex items-center gap-1 text-fg-muted">
				{children}
				<ArrowSquareOutIcon className="size-3" aria-hidden="true" />
			</span>
		);
	}
	return (
		<a
			href={href}
			target="_blank"
			rel="noopener noreferrer"
			className="inline-flex items-center gap-1 text-fg underline decoration-dashed decoration-fg-muted underline-offset-4 transition-colors hover:text-fg-secondary"
		>
			{children}
			<ArrowSquareOutIcon className="size-3" aria-hidden="true" />
		</a>
	);
}

const QUOTE_COUNTDOWN_RADIUS = 10;
const QUOTE_COUNTDOWN_DURATION_S = 30;

export function QuoteCountdown({ dataUpdatedAt }: { dataUpdatedAt: number }) {
	const [remaining, setRemaining] = useState(QUOTE_COUNTDOWN_DURATION_S);

	useEffect(() => {
		function tick() {
			const elapsed = (Date.now() - dataUpdatedAt) / 1000;
			setRemaining(Math.max(0, Math.ceil(QUOTE_COUNTDOWN_DURATION_S - elapsed)));
		}
		tick();
		const id = setInterval(tick, 1000);
		return () => clearInterval(id);
	}, [dataUpdatedAt]);

	const circumference = 2 * Math.PI * QUOTE_COUNTDOWN_RADIUS;
	const offset = circumference * (1 - remaining / QUOTE_COUNTDOWN_DURATION_S);

	return (
		<div className="relative flex size-7 items-center justify-center shrink-0">
			<svg className="size-7 -rotate-90" viewBox="0 0 24 24" role="img" aria-label="Quote countdown">
				<circle
					cx="12"
					cy="12"
					r={QUOTE_COUNTDOWN_RADIUS}
					fill="none"
					stroke="currentColor"
					strokeWidth="2"
					className="text-control-hover"
				/>
				<circle
					cx="12"
					cy="12"
					r={QUOTE_COUNTDOWN_RADIUS}
					fill="none"
					stroke="currentColor"
					strokeWidth="2"
					className="text-fg-secondary transition-[stroke-dashoffset] duration-1000 ease-linear motion-reduce:transition-none"
					strokeDasharray={circumference}
					strokeDashoffset={offset}
					strokeLinecap="round"
				/>
			</svg>
			<span className="absolute text-xs tabular-nums font-medium text-fg">{remaining}</span>
		</div>
	);
}

export function StatusBadgeIcon({ children }: { children: React.ReactNode }) {
	return <div className="flex size-12 items-center justify-center rounded-8 bg-control">{children}</div>;
}

export const disclosureTriggerClass =
	"group flex h-7 w-full items-center justify-between rounded-8 px-2 text-xs text-fg-muted transition-colors hover:bg-control hover:text-fg";
