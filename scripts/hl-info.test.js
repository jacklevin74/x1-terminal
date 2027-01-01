import assert from "node:assert/strict";
import test from "node:test";
import info from "../api/hl/info.js";

async function call(body, site = "same-origin") {
	const response = {
		setHeader() {},
		end(text) {
			this.body = text;
		},
	};
	await info(
		{ method: "POST", headers: { "content-type": "application/json", "sec-fetch-site": site }, body },
		response,
	);
	return response;
}

test("only forwards approved read bodies and keeps upstream credentials private", async (t) => {
	process.env.QUICKNODE_HL_INFO_URL = "https://example.hype-mainnet.quiknode.pro/secret/info";
	const fetcher = t.mock.method(globalThis, "fetch", async (url, init) => {
		assert.equal(url.href, process.env.QUICKNODE_HL_INFO_URL);
		assert.equal(init.body, '{"type":"allMids"}');
		assert.equal(init.redirect, "error");
		return Response.json({ BTC: "1" });
	});
	for (const body of [
		{ type: "order" },
		{ type: "allMids", signature: {} },
		{ type: "userFills", user: "bad" },
		{ type: "candleSnapshot", req: {} },
	]) {
		assert.equal((await call(body)).statusCode, 400);
	}
	assert.equal((await call({ type: "allMids" }, "cross-site")).statusCode, 403);
	assert.equal(fetcher.mock.callCount(), 0);
	assert.equal((await call({ type: "allMids" })).body, '{"BTC":"1"}');
	fetcher.mock.mockImplementation(async () => new Response("secret", { status: 429 }));
	const retry = await call({ type: "allMids" });
	assert.equal(retry.statusCode, 429);
	assert.ok(!retry.body.includes("secret"));
	fetcher.mock.mockImplementation(async () => Response.json({ error: "secret" }));
	assert.equal((await call({ type: "allMids" })).statusCode, 502);
	process.env.QUICKNODE_HL_INFO_URL = "https://other.example/secret/info";
	assert.equal((await call({ type: "allMids" })).statusCode, 503);
});
