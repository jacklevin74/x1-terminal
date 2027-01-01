import assert from "node:assert/strict";
import { once } from "node:events";
import test from "node:test";
import { builder, gateway } from "./relay.mjs";

const token = "a".repeat(64);
const order = () => ({
	action: {
		type: "order",
		orders: [{ a: 0, b: true, p: "10000", s: "0.002", r: false, t: { limit: { tif: "Ioc" } } }],
		grouping: "na",
		builder: { ...builder },
	},
	signature: { r: `0x${"a".repeat(64)}`, s: `0x${"b".repeat(64)}`, v: 27 },
	nonce: Date.now(),
	expiresAfter: Date.now() + 20000,
});
async function setup(t, send, limit) {
	const server = gateway({ send }, token, limit);
	server.listen(0, "127.0.0.1");
	await once(server, "listening");
	t.after(() => server.close());
	return async (payload, credential = token) => {
		const r = await fetch(`http://127.0.0.1:${server.address().port}/exchange`, {
			method: "POST",
			headers: { authorization: `Bearer ${credential}` },
			body: JSON.stringify(payload),
		});
		return { code: r.status, ...(await r.json()) };
	};
}

test("denies unauthorized, expired, wrong fee and non-order requests before forwarding", async (t) => {
	const send = t.mock.fn();
	const post = await setup(t, send);
	assert.equal((await post(order(), "incorrect")).code, 401);
	for (const mutate of [
		(p) => {
			p.expiresAfter = 0;
		},
		(p) => {
			p.action.type = "withdraw3";
		},
		(p) => {
			p.action.builder.f = 51;
		},
		(p) => {
			p.action.builder.b = "other";
		},
		(p) => {
			p.signature = null;
		},
	]) {
		const p = order();
		mutate(p);
		assert.equal((await post(p)).code, 400);
	}
	assert.equal(send.mock.callCount(), 0);
});

test("same signed bytes coalesce, builder and key order survive, conflict is blocked", async (t) => {
	const p = order();
	const send = t.mock.fn(async () => {
		await new Promise((r) => setTimeout(r, 50));
		return { state: "answered", body: { status: "ok" } };
	});
	const post = await setup(t, send);
	const pair = await Promise.all([post(p), post(p)]);
	assert.equal(pair.filter((r) => r.cached).length, 1);
	for (const r of pair) assert.equal(r.body.status, "ok");
	assert.equal(JSON.stringify(send.mock.calls[0].arguments[0]), JSON.stringify(p));
	p.action.orders[0].s = "0.003";
	assert.equal((await post(p)).code, 409);
	assert.equal(send.mock.callCount(), 1);
});

test("ambiguous upstream failures stay unknown and never replay", async (t) => {
	const p = order();
	const send = t.mock.fn(() => {
		throw Error("disconnect");
	});
	const post = await setup(t, send);
	assert.equal((await post(p)).state, "unknown");
	assert.equal((await post(p)).cached, true);
	assert.equal(send.mock.callCount(), 1);
});

test("rate limits and disconnected sockets surface as unsent", async (t) => {
	const post = await setup(t, async () => ({ state: "unsent" }), 1);
	assert.equal((await post(order())).state, "unsent");
	assert.equal((await post(order())).code, 429);
});
