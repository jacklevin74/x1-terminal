// Only display reads of public HyperCore data. Never forward client headers, URLs, or signed actions.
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
]);
const only = (obj, keys) => Object.keys(obj).every((key) => keys.includes(key));
function valid(body) {
	if (!body || typeof body !== "object" || JSON.stringify(body).length > 1024) return false;
	if (body.type === "spotMetaAndAssetCtxs") return only(body, ["type"]);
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

// Forwarded addresses are forgeable unless a proxy we control sets them.
function clientIp(req) {
	if (process.env.VERCEL) return req.headers["x-vercel-forwarded-for"];
	if (process.env.X1_INFO_TRUST_PROXY === "true" && req.headers["x-real-ip"]) return req.headers["x-real-ip"];
	return req.socket?.remoteAddress;
}

function sameOrigin(req) {
	const site = req.headers["sec-fetch-site"];
	if (site && site !== "same-origin") return false;
	try {
		return new URL(req.headers.origin).host === req.headers.host;
	} catch {
		return false;
	}
}

// Vercel parses JSON bodies. A plain Node server leaves the stream unread.
async function readBody(req) {
	if (req.body !== undefined) return req.body;
	let text = "";
	for await (const chunk of req) {
		text += chunk;
		if (text.length > 2048) return null;
	}
	return JSON.parse(text);
}

function nodeUrl() {
	if (!process.env.HL_NODE_INFO_URL) return null;
	const url = new URL(process.env.HL_NODE_INFO_URL);
	return /^https?:$/.test(url.protocol) && url.pathname.endsWith("/info") ? url : null;
}

function quickNodeUrl() {
	const value = process.env.QUICKNODE_HL_INFO_URL || process.env.HYPERLIQUID_EVM_RPC_URL;
	if (!value) return null;
	const url = new URL(value);
	if (url.protocol !== "https:" || !url.hostname.endsWith(".hype-mainnet.quiknode.pro")) return null;
	url.pathname = url.pathname.replace(/\/evm\/?$/, "/info");
	return url.pathname.endsWith("/info") ? url : null;
}

function configured(getUrl) {
	try {
		return getUrl();
	} catch {
		return null;
	}
}

async function read(url, body, timeout) {
	const result = await fetch(url, {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify(body),
		redirect: "error",
		signal: AbortSignal.timeout(timeout),
	});
	if (!result.ok) {
		const retry = result.headers.get("retry-after");
		return { status: result.status, retry: retry && /^\d{1,6}$/.test(retry) ? retry : undefined };
	}
	const data = await result.json();
	return data === null || data.error || data.type === "error" ? { status: 502 } : { status: 200, data };
}

// A node that is down, or lacks one read type, must not delay every request for that type.
const nodePausedUntil = new Map();
async function readNode(body) {
	const url = configured(nodeUrl);
	if (!url || Date.now() < (nodePausedUntil.get(body.type) ?? 0)) return null;
	const result = await read(url, body, 1500).catch(() => null);
	if (result?.status === 200) return result;
	nodePausedUntil.set(body.type, Date.now() + 30000);
	return null;
}

// Owner's read order: own node, then QuickNode. The browser falls back to Hyperliquid on any failure.
export default async function info(req, res) {
	res.setHeader("Cache-Control", "no-store");
	res.setHeader("Content-Type", "application/json");
	function fail(status) {
		res.statusCode = status;
		res.end('{"error":"Read unavailable"}');
	}
	if (process.env.X1_INFO_PROXY !== "true") return fail(404);
	if (req.method !== "POST") return fail(405);
	if (!sameOrigin(req)) return fail(403);
	if (req.headers["content-type"]?.split(";")[0] !== "application/json") return fail(400);
	if (!allowed(clientIp(req))) return fail(429);
	let body;
	try {
		body = await readBody(req);
	} catch {
		return fail(400);
	}
	if (!valid(body)) return fail(400);
	try {
		let result = await readNode(body);
		if (!result) {
			const url = configured(quickNodeUrl);
			if (!url) return fail(503);
			result = await read(url, body, 3500);
		}
		if (result.status === 429) {
			if (result.retry) res.setHeader("Retry-After", result.retry);
			return fail(429);
		}
		if (result.status !== 200) return fail(502);
		res.statusCode = 200;
		res.end(JSON.stringify(result.data));
	} catch {
		return fail(502);
	}
}
