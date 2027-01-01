import type { IRequestTransport } from "@nktkas/hyperliquid";

const proxyReads = new Set([
	"spotMetaAndAssetCtxs",
	"candleSnapshot",
	"userFillsByTime",
	"userFills",
	"historicalOrders",
	"userFunding",
	"userNonFundingLedgerUpdates",
	"portfolio",
	"clearinghouseState",
	"spotClearinghouseState",
	"frontendOpenOrders",
]);

// The longest one read may wait for rate limits, and the longest cooldown a server can impose.
const MAX_WAIT_MS = 10_000;
const MAX_COOLDOWN_MS = 60_000;

function retryAfter(response: Response | undefined) {
	const value = response?.headers?.get("retry-after");
	if (!value) return 0;
	return Math.max(0, (/^\d+$/.test(value) ? Number(value) * 1000 : Date.parse(value) - Date.now()) || 0);
}

function wait(ms: number, signal?: AbortSignal) {
	return new Promise<void>((resolve, reject) => {
		const timer = setTimeout(() => {
			signal?.removeEventListener("abort", abort);
			resolve();
		}, ms);
		function abort() {
			clearTimeout(timer);
			reject(signal?.reason);
		}
		signal?.addEventListener("abort", abort, { once: true });
	});
}

// Display reads only. Each network has its own read budget. Exchange requests never enter this queue.
export function infoTransport(direct: IRequestTransport, proxy?: IRequestTransport): IRequestTransport {
	let proxyUntil = 0;
	let directUntil = 0;
	let failures = 0;
	let nextSlot = 0;
	let rateLimit: unknown;
	return {
		isTestnet: direct.isTestnet,
		async request<T>(endpoint: "info" | "exchange" | "explorer", payload: unknown, signal?: AbortSignal): Promise<T> {
			if (endpoint !== "info") return direct.request<T>(endpoint, payload, signal);
			signal?.throwIfAborted();
			const type = (payload as { type?: string } | null)?.type;
			if (proxy && !direct.isTestnet && type && proxyReads.has(type) && Date.now() >= proxyUntil) {
				try {
					return await proxy.request<T>("info", payload, signal);
				} catch (error) {
					signal?.throwIfAborted();
					const response = (error as { response?: Response })?.response;
					proxyUntil = Math.max(proxyUntil, Date.now() + Math.max(30000, retryAfter(response)));
				}
			}
			const deadline = Date.now() + MAX_WAIT_MS;
			for (let attempt = 0; ; attempt++) {
				// Space out the backlog when a rate limit expires. Recheck if another read extended it.
				while (Date.now() < directUntil || Date.now() < nextSlot) {
					const slot = Math.max(directUntil, nextSlot);
					if (slot > deadline) throw rateLimit;
					nextSlot = slot + 200;
					await wait(Math.max(0, slot - Date.now()), signal);
					signal?.throwIfAborted();
					if (Date.now() >= directUntil) break;
				}
				try {
					const data = await direct.request<T>("info", payload, signal);
					if (Date.now() >= directUntil) failures = 0;
					return data;
				} catch (error) {
					signal?.throwIfAborted();
					const response = (error as { response?: Response })?.response;
					if (response?.status !== 429) throw error;
					rateLimit = error;
					const now = Date.now();
					if (now >= directUntil) failures = Math.min(failures + 1, 5);
					directUntil = Math.max(
						directUntil,
						now + Math.min(MAX_COOLDOWN_MS, Math.max(retryAfter(response), 5000 * 2 ** (failures - 1))),
					);
					if (attempt >= 1) throw error;
				}
			}
		},
	};
}
