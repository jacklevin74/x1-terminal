import assert from "node:assert/strict";
import { Readable } from "node:stream";
import test, { beforeEach } from "node:test";
import info from "../api/hl/info.js";

const NODE = "http://node.invalid/info";
const QUICKNODE = "https://example.hype-mainnet.quiknode.pro/secret/info";
const user = `0x${"ab".repeat(20)}`;
const candles = { type: "candleSnapshot", req: { coin: "BTC", interval: "1m", startTime: 1 } };
const sameOrigin = {
	"content-type": "application/json",
	"sec-fetch-site": "same-origin",
	origin: "https://x1.example",
	host: "x1.example",
};

let ip = 0;
beforeEach(() => {
	ip++;
	for (const key of ["VERCEL", "HYPERLIQUID_EVM_RPC_URL", "HL_NODE_INFO_URL", "X1_INFO_TRUST_PROXY"])
		delete process.env[key];
	process.env.X1_INFO_PROXY = "true";
	process.env.QUICKNODE_HL_INFO_URL = QUICKNODE;
});

async function send(request) {
	const response = {
		headers: {},
		setHeader(name, value) {
			this.headers[name] = value;
		},
		end(text) {
			this.body = text;
		},
	};
	await info(request, response);
	return response;
}
function call(body, headers = {}) {
	return send({
		method: "POST",
		headers: { ...sameOrigin, ...headers },
		socket: { remoteAddress: `10.0.0.${ip}` },
		body,
	});
}

test("stays off without an explicit opt-in even when a provider secret exists", async (t) => {
	const fetcher = t.mock.method(globalThis, "fetch", async () => Response.json([]));
	delete process.env.X1_INFO_PROXY;
	assert.equal((await call(candles)).statusCode, 404);
	assert.equal(fetcher.mock.callCount(), 0);
});

test("only forwards approved read bodies and keeps upstream credentials private", async (t) => {
	const fetcher = t.mock.method(globalThis, "fetch", async (url, init) => {
		assert.equal(url.href, QUICKNODE);
		assert.equal(init.body, JSON.stringify(candles));
		assert.equal(init.redirect, "error");
		return Response.json([1]);
	});
	for (const body of [
		{ type: "order" },
		{ type: "allMids" },
		{ type: "meta" },
		{ type: "spotMetaAndAssetCtxs", signature: {} },
		{ type: "userFills", user: "bad" },
		{ type: "candleSnapshot", req: {} },
	]) {
		assert.equal((await call(body)).statusCode, 400);
	}
	assert.equal(fetcher.mock.callCount(), 0);
	assert.equal((await call(candles)).body, "[1]");
	fetcher.mock.mockImplementation(
		async () => new Response("secret", { status: 429, headers: { "Retry-After": "7" } }),
	);
	const retry = await call(candles);
	assert.equal(retry.statusCode, 429);
	assert.equal(retry.headers["Retry-After"], "7");
	assert.ok(!retry.body.includes("secret"));
	fetcher.mock.mockImplementation(async () => Response.json({ error: "secret" }));
	assert.equal((await call(candles)).statusCode, 502);
	process.env.QUICKNODE_HL_INFO_URL = "https://other.example/secret/info";
	assert.equal((await call(candles)).statusCode, 503);
});

test("rejects foreign and missing origins", async (t) => {
	const fetcher = t.mock.method(globalThis, "fetch", async () => Response.json([]));
	assert.equal((await call(candles, { "sec-fetch-site": "cross-site" })).statusCode, 403);
	assert.equal((await call(candles, { origin: "https://other.example" })).statusCode, 403);
	assert.equal((await call(candles, { origin: undefined, "sec-fetch-site": undefined })).statusCode, 403);
	assert.equal(fetcher.mock.callCount(), 0);
});

test("reads the owner's node first, then QuickNode, and pauses a failing node read", async (t) => {
	process.env.HL_NODE_INFO_URL = NODE;
	const urls = [];
	let nodeUp = true;
	t.mock.method(globalThis, "fetch", async (url) => {
		urls.push(url.href);
		if (url.href === NODE && !nodeUp) throw new Error("unreachable node.invalid");
		return Response.json({ from: url.href === NODE ? "node" : "quicknode" });
	});
	const state = { type: "clearinghouseState", user };
	assert.equal((await call(state)).body, '{"from":"node"}');
	assert.deepEqual(urls.splice(0), [NODE]);

	nodeUp = false;
	assert.equal((await call(state)).body, '{"from":"quicknode"}');
	assert.deepEqual(urls.splice(0), [NODE, QUICKNODE]);
	await call(state);
	assert.deepEqual(urls.splice(0), [QUICKNODE]);

	nodeUp = true;
	assert.equal((await call({ type: "spotClearinghouseState", user })).body, '{"from":"node"}');
	assert.deepEqual(urls.splice(0), [NODE]);
	await call(candles);
	assert.deepEqual(urls.splice(0), [NODE]);

	delete process.env.QUICKNODE_HL_INFO_URL;
	const failed = await call(state);
	assert.equal(failed.statusCode, 503);
	assert.ok(!failed.body.includes("node.invalid"));
});

test("parses a plain Node request stream", async (t) => {
	t.mock.method(globalThis, "fetch", async () => Response.json([1]));
	const stream = (text) =>
		Object.assign(Readable.from([text]), {
			method: "POST",
			headers: sameOrigin,
			socket: { remoteAddress: `10.0.0.${ip}` },
		});
	assert.equal((await send(stream(JSON.stringify(candles)))).statusCode, 200);
	assert.equal((await send(stream("{"))).statusCode, 400);
	assert.equal((await send(stream(" ".repeat(3000)))).statusCode, 400);
});

test("limits each client, and trusts a proxy address only when configured", async (t) => {
	t.mock.method(globalThis, "fetch", async () => Response.json([]));
	const from = (address) => call(candles, { "x-real-ip": address, "x-vercel-forwarded-for": address });
	for (let i = 0; i < 120; i++) assert.equal((await from(`192.0.2.${i}`)).statusCode, 200);
	assert.equal((await from("192.0.2.200")).statusCode, 429);
	process.env.X1_INFO_TRUST_PROXY = "true";
	assert.equal((await from("192.0.2.200")).statusCode, 200);
});
