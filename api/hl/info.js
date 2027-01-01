// Only public HyperCore reads. Never forward client headers, URLs, or signed actions.
const markets = new Set([
	"allMids",
	"meta",
	"spotMeta",
	"perpDexs",
	"allPerpMetas",
	"metaAndAssetCtxs",
	"spotMetaAndAssetCtxs",
]);
const accounts = new Set([
	"userFillsByTime",
	"userFills",
	"historicalOrders",
	"userFunding",
	"userNonFundingLedgerUpdates",
	"portfolio",
	"clearinghouseState",
	"spotClearinghouseState",
	"frontendOpenOrders",
	"subAccounts",
]);
const only = (obj, keys) => Object.keys(obj).every((key) => keys.includes(key));
function valid(body) {
	if (!body || typeof body !== "object" || JSON.stringify(body).length > 1024) return false;
	if (markets.has(body.type))
		return only(body, ["type", "dex"]) && (body.dex === undefined || typeof body.dex === "string");
	if (body.type === "candleSnapshot") {
		const r = body.req;
		return (
			only(body, ["type", "req"]) &&
			r &&
			only(r, ["coin", "interval", "startTime", "endTime"]) &&
			typeof r.coin === "string" &&
			typeof r.interval === "string" &&
			Number.isSafeInteger(r.startTime) &&
			(r.endTime === undefined || Number.isSafeInteger(r.endTime))
		);
	}
	return (
		accounts.has(body.type) &&
		typeof body.user === "string" &&
		/^0x[0-9a-f]{40}$/i.test(body.user) &&
		only(body, ["type", "user", "startTime", "endTime", "aggregateByTime", "dex"]) &&
		(body.dex === undefined || typeof body.dex === "string") &&
		(body.aggregateByTime === undefined || typeof body.aggregateByTime === "boolean") &&
		[body.startTime, body.endTime].every((t) => t === undefined || Number.isSafeInteger(t))
	);
}

// Per-instance burst protection. The provider's plan limit applies across instances.
const clients = new Map();
function allowed(ip) {
	const now = Date.now();
	for (const [key, entry] of clients) if (entry.until <= now) clients.delete(key);
	if (!clients.has(ip)) {
		if (clients.size >= 4096) return false;
		clients.set(ip, { until: now + 60000, count: 0 });
	}
	return ++clients.get(ip).count <= 120;
}

export default async function info(req, res) {
	res.setHeader("Cache-Control", "no-store");
	res.setHeader("Content-Type", "application/json");
	function fail(status) {
		res.statusCode = status;
		res.end('{"error":"Read unavailable"}');
	}
	if (req.method !== "POST") return fail(405);
	if (req.headers["sec-fetch-site"] && req.headers["sec-fetch-site"] !== "same-origin") return fail(403);
	if (req.headers["content-type"]?.split(";")[0] !== "application/json" || !valid(req.body)) return fail(400);
	if (!allowed(req.headers["x-vercel-forwarded-for"] || req.socket?.remoteAddress)) return fail(429);
	try {
		const url = new URL(process.env.QUICKNODE_HL_INFO_URL || process.env.HYPERLIQUID_EVM_RPC_URL);
		if (url.protocol !== "https:" || !url.hostname.endsWith(".hype-mainnet.quiknode.pro")) return fail(503);
		url.pathname = url.pathname.replace(/\/evm\/?$/, "/info");
		if (!url.pathname.endsWith("/info")) return fail(503);
		const result = await fetch(url, {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify(req.body),
			redirect: "error",
			signal: AbortSignal.timeout(4500),
		});
		if (result.status === 429) {
			const retry = result.headers.get("retry-after");
			if (retry && /^\d{1,6}$/.test(retry)) res.setHeader("Retry-After", retry);
			return fail(429);
		}
		if (!result.ok) return fail(502);
		const data = await result.json();
		if (data?.error || data?.type === "error") return fail(502);
		res.statusCode = 200;
		res.end(JSON.stringify(data));
	} catch {
		return fail(502);
	}
}
