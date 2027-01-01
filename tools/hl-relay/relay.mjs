import { createHash, timingSafeEqual } from "node:crypto";
import { createServer } from "node:http";
import { performance } from "node:perf_hooks";
import { pathToFileURL } from "node:url";

export const origin = "https://api.hyperliquid-testnet.xyz";
export const builder = { b: "0x95e1642b6c06e06e6ad9412a90e908dcb09f6c1a", f: 50 };
const digest = (value) => createHash("sha256").update(value).digest();

// A single socket for the run. Never replay an ambiguous submission.
export async function connect() {
	const ws = new WebSocket("wss://api.hyperliquid-testnet.xyz/ws");
	const pending = new Map();
	let id = 0;
	await new Promise((resolve, reject) => {
		const timer = setTimeout(() => {
			reject(Error("connect timeout"));
			ws.close();
		}, 10000);
		ws.onopen = () => {
			clearTimeout(timer);
			resolve();
		};
		ws.onerror = () => {
			clearTimeout(timer);
			reject(Error("connect failed"));
		};
	});
	ws.onmessage = ({ data }) => {
		let m;
		try {
			m = JSON.parse(data);
		} catch {
			return;
		}
		if (m.channel !== "post") return;
		const reply = m.data?.response;
		pending.get(m.data?.id)?.(reply?.type === "action" ? reply.payload : null);
	};
	const heartbeat = setInterval(() => {
		if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ method: "ping" }));
	}, 20000);
	ws.onclose = (event) => {
		clearInterval(heartbeat);
		if (event.code !== 1000) console.error("Upstream socket closed", event.code);

		for (const finish of pending.values()) finish(null);
	};
	return {
		close: () => ws.close(1000),
		send(payload) {
			if (ws.readyState !== WebSocket.OPEN || pending.size >= 8) return Promise.resolve({ state: "unsent" });
			const key = ++id;
			return new Promise((resolve) => {
				const timer = setTimeout(() => finish(null), 8000);
				function finish(body) {
					clearTimeout(timer);
					pending.delete(key);
					resolve(body?.status === "ok" || body?.status === "err" ? { state: "answered", body } : { state: "unknown" });
				}
				pending.set(key, finish);
				try {
					ws.send(JSON.stringify({ method: "post", id: key, request: { type: "action", payload } }));
				} catch {
					finish(null);
				}
			});
		},
	};
}

// Narrow prototype: short-lived testnet orders only, no transfers or approvals.
function valid(p, now) {
	const a = p?.action,
		sig = p?.signature;
	return (
		a?.type === "order" &&
		a.builder?.b === builder.b &&
		a.builder.f === builder.f &&
		Array.isArray(a.orders) &&
		a.orders.length === 1 &&
		Number.isSafeInteger(p.nonce) &&
		Math.abs(now - p.nonce) < 30000 &&
		Number.isSafeInteger(p.expiresAfter) &&
		p.expiresAfter > now &&
		p.expiresAfter <= p.nonce + 30000 &&
		[27, 28].includes(sig?.v) &&
		[sig.r, sig.s].every((x) => typeof x === "string" && /^0x[0-9a-f]{64}$/i.test(x))
	);
}

export function gateway(upstream, token, limit = 120) {
	if (!/^[a-f0-9]{64}$/.test(token ?? "")) throw Error("Expected 32-byte hex token");
	const expected = digest(`Bearer ${token}`);
	const cache = new Map();
	const arrivals = [];
	return createServer({ requestTimeout: 10000, headersTimeout: 5000 }, async (req, res) => {
		const reply = (code, obj = { state: "unsent" }) => {
			res.writeHead(code, { "Content-Type": "application/json", "Cache-Control": "no-store" });
			res.end(JSON.stringify(obj));
		};
		if (!timingSafeEqual(expected, digest(req.headers.authorization ?? ""))) return reply(401);
		if (req.method !== "POST" || req.url !== "/exchange") return reply(404);
		let input = "";
		try {
			for await (const chunk of req) {
				if (input.length + chunk.length > 8192) return reply(413);
				input += chunk.toString();
			}
		} catch {
			return reply(400);
		}
		let p;
		try {
			p = JSON.parse(input);
		} catch {
			return reply(400);
		}
		const now = Date.now();
		if (!valid(p, now)) return reply(400);
		while (arrivals.length && arrivals[0] <= now - 60000) arrivals.shift();
		if (arrivals.length >= limit) return reply(429);
		arrivals.push(now);
		for (const [key, entry] of cache) if (entry.until <= now) cache.delete(key);
		const key = digest([p.signature.r, p.signature.s, p.signature.v, p.nonce].join(":").toLowerCase()).toString("hex");
		const prior = cache.get(key);
		if (prior) {
			if (prior.input !== input) return reply(409, { state: "conflict" });
			return reply(200, { ...(await prior.result), cached: true });
		}
		const start = performance.now();
		const result = Promise.resolve()
			.then(() => upstream.send(p))
			.catch(() => ({ state: "unknown" }))
			.then((r) => ({ ...r, upstreamMs: performance.now() - start }));
		cache.set(key, { input, until: p.expiresAfter, result });
		reply(200, await result);
	});
}

export async function serve() {
	const token = process.env.RELAY_TOKEN;
	const upstream = await connect();
	const server = gateway(upstream, token);
	server.listen(18782, "127.0.0.1", () => console.log("ready"));
	const lifetime = setTimeout(() => process.exit(0), 10 * 60 * 1000);
	lifetime.unref();
	process.stdin.resume();
	process.stdin.on("end", () => {
		upstream.close();
		server.close();
	});
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await serve();
