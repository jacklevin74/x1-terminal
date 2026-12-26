import { AUTO_TRADER_API } from "./auto-trader";

function autoTraderOrigin() {
	try {
		const url = new URL(AUTO_TRADER_API);
		return url.protocol === "https:" ? url.origin : "https://wxnt-sale-sim.vercel.app";
	} catch {
		return "https://wxnt-sale-sim.vercel.app";
	}
}

// vercel.json serves this policy as a static string, so it must not repeat sources.
function uniqueSources(sources: string[]) {
	return [...new Set(sources)].join(" ");
}

// script-src keeps 'unsafe-inline': the TradingView charting library boots its blob: iframe
// with inline <script> blocks, and that document inherits this policy.
export const cspDirectives: Record<string, string> = {
	"default-src": "'self'",
	"base-uri": "'self'",
	"object-src": "'none'",
	"frame-ancestors": "'none'",
	"form-action": "'self'",
	"img-src": "'self' data: blob: https:",
	"font-src": "'self' data:",
	"style-src": "'self' blob: 'unsafe-inline'",
	"script-src": "'self' blob: 'unsafe-inline'",
	"connect-src": uniqueSources([
		"'self'",
		"https://app.hyperliquid.xyz",
		"https://wxnt-sale-sim.vercel.app",
		autoTraderOrigin(),
		"https://api.hyperliquid.xyz",
		"https://api.hyperunit.xyz",
		"https://api.mainnet-beta.solana.com",
		"https://solana-rpc.publicnode.com",
		// @solana/web3.js confirmTransaction subscribes over the RPC's WebSocket endpoint.
		"wss://solana-rpc.publicnode.com",
		"https://api.hyperliquid-testnet.xyz",
		"wss://api.hyperliquid.xyz",
		"wss://api.hyperliquid-testnet.xyz",
		"https://relay.walletconnect.com",
		"wss://relay.walletconnect.com",
		"https://relay.walletconnect.org",
		"wss://relay.walletconnect.org",
		"https://api.web3modal.com",
		"https://api.web3modal.org",
		"https://pulse.walletconnect.org",
		"https://ethereum-rpc.publicnode.com",
		// wagmi's default Arbitrum transport: USDC balance and receipt polling for deposits.
		"https://arb1.arbitrum.io",
		"https://li.quest",
		"https://gas.api.infura.io",
	]),
	"worker-src": "'self' blob:",
	"frame-src":
		"'self' blob: https://verify.walletconnect.com https://verify.walletconnect.org https://secure.walletconnect.com",
	"manifest-src": "'self'",
};

export const contentSecurityPolicy = Object.entries(cspDirectives)
	.map(([directive, value]) => `${directive} ${value}`)
	.join("; ");

export const securityHeaders: Record<string, string> = {
	"content-security-policy": contentSecurityPolicy,
	"permissions-policy": "camera=(self), microphone=(), geolocation=(), payment=()",
	"referrer-policy": "strict-origin-when-cross-origin",
	"x-content-type-options": "nosniff",
	"x-frame-options": "DENY",
};
