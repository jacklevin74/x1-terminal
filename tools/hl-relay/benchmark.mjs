import { performance } from "node:perf_hooks";
import { signL1Action } from "@nktkas/hyperliquid/signing";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { builder, connect, origin } from "./relay.mjs";

const token = process.env.RELAY_TOKEN;
if (!token) throw Error("Missing RELAY_TOKEN");
const wallet = privateKeyToAccount(generatePrivateKey());
const rounds = Number(process.argv[2] ?? 60);
if (!Number.isInteger(rounds) || rounds < 1 || rounds > 100) throw Error("Use 1–100 rounds");
const ws = await connect();
const relay = "http://127.0.0.1:18782/exchange";
async function post(url, payload) {
	const response = await fetch(url, {
		method: "POST",
		headers: { "Content-Type": "application/json", ...(url === relay ? { Authorization: `Bearer ${token}` } : {}) },
		body: JSON.stringify(payload),
		signal: AbortSignal.timeout(11000),
	});
	if (!response.ok) throw Error(`HTTP ${response.status}`);
	return { ...(await response.json()), code: response.status };
}
const paths = {
	http: async (p) => ({ state: "answered", body: await post(`${origin}/exchange`, p) }),
	ws: (p) => ws.send(p),
	relay: (p) => post(relay, p),
};
const samples = [];
const names = Object.keys(paths);
let outcome;
try {
	for (let i = -3; i < rounds; i++) {
		for (let j = 0; j < 3; j++) {
			const path = names[(i + 3 + j) % 3];
			const nonce = Date.now(),
				expiresAfter = nonce + 20000;
			// Unfunded ephemeral account, non-marketable BTC buy, immediate-or-cancel.
			const action = {
				type: "order",
				orders: [{ a: 0, b: true, p: "10000", s: "0.002", r: false, t: { limit: { tif: "Ioc" } } }],
				grouping: "na",
				builder: { ...builder },
			};
			const signature = await signL1Action({ wallet, action, nonce, expiresAfter, isTestnet: true });
			const payload = { action, nonce, signature, expiresAfter };
			const start = performance.now();
			const r = await paths[path](payload);
			const ms = performance.now() - start;
			if (r.state !== "answered" || r.cached) throw Error(`${path} round ${i} HTTP ${r.code} ${r.state} (no retries)`);
			const message = r.body?.status === "err" ? r.body.response : r.body?.response?.data?.statuses?.[0]?.error;
			if (typeof message !== "string") throw Error("Unexpected result, stopping");
			if (!message.toLowerCase().includes(wallet.address.toLowerCase()))
				throw Error(`Did not confirm signer for ${path}`);
			const normalized = message.replace(/0x[a-fA-F0-9]{40}/g, "[address]");
			if (!outcome) {
				outcome = normalized;
				console.error("Exchange response:", outcome);
			}
			if (normalized !== outcome || /rate limit|too many/i.test(normalized))
				throw Error(`Response changed: ${normalized}`);
			if (i >= 0) samples.push({ i, path, ms, upstreamMs: r.upstreamMs });
		}
		if (i % 10 === 0) console.error(i, "rounds");
	}
} finally {
	ws.close();
}
function stats(values) {
	const v = values.sort((a, b) => a - b);
	const q = (p) => Number(v[Math.ceil(v.length * p) - 1].toFixed(1));
	return { n: v.length, p50: q(0.5), p95: q(0.95), p99: q(0.99) };
}
const summary = Object.fromEntries(
	names.map((name) => [name, stats(samples.filter((s) => s.path === name).map((s) => s.ms))]),
);
summary.upstream = stats(samples.filter((s) => s.path === "relay").map((s) => s.upstreamMs));
console.log(JSON.stringify({ outcome, summary, samples }));
