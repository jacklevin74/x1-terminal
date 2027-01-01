import { infoPersistedKey } from "@hypeterminal/hl-react";
import { QueryClient } from "@tanstack/react-query";
import { expect, it } from "vitest";
import { assertMarketsReady } from "@/lib/trade/order-guard";

const perpMetas = [{ universe: [{ name: "BTC" }] }, { universe: [{ name: "xyz:GOLD" }] }];
const spotMeta = { universe: [{ name: "@107", index: 107 }], tokens: [] };

function clientWith(env: "Mainnet" | "Testnet", lists: { allPerpMetas?: unknown; spotMeta?: unknown }) {
	const client = new QueryClient();
	if (lists.allPerpMetas) client.setQueryData(infoPersistedKey(env, "allPerpMetas", undefined), lists.allPerpMetas);
	if (lists.spotMeta) client.setQueryData(infoPersistedKey(env, "spotMeta", undefined), lists.spotMeta);
	return client;
}
const all = { allPerpMetas: perpMetas, spotMeta };
const check = (client: QueryClient, assets: (number | string)[]) =>
	assertMarketsReady(client, "mainnet", "mainnet", assets);

it("accepts known perpetual, builder and spot assets, alone and together", () => {
	const client = clientWith("Mainnet", all);
	for (const assets of [[0], [110000], [10107], [0, 110000, 10107]]) expect(() => check(client, assets)).not.toThrow();
});

it("needs only the list of each asset in the request", () => {
	const perpOnly = clientWith("Mainnet", { allPerpMetas: perpMetas });
	expect(() => check(perpOnly, [0, 110000])).not.toThrow();
	expect(() => check(perpOnly, [0, 10107])).toThrow("still loading");
	const spotOnly = clientWith("Mainnet", { spotMeta });
	expect(() => check(spotOnly, [10107])).not.toThrow();
	expect(() => check(spotOnly, [10107, 0])).toThrow("still loading");
	expect(() => check(spotOnly, [110000])).toThrow("still loading");
});

it.each([
	["no assets", []],
	["a perpetual outside the list", [1]],
	["a spot pair outside the list", [10000]],
	["a builder asset outside the list", [110001]],
	["an unknown builder dex", [120000]],
	["builder numbering for the main dex", [100000]],
	["a negative number", [-1]],
	["a fraction", [0.5]],
	["NaN", [Number.NaN]],
	["text", ["0"]],
	["a known and an unknown asset", [0, 1]],
] as [string, (number | string)[]][])("blocks %s", (_, assets) => {
	expect(() => check(clientWith("Mainnet", all), assets)).toThrow("not in the current market list");
});

it("ignores lists from the other network", () => {
	const client = clientWith("Testnet", all);
	expect(() => check(client, [0])).toThrow("still loading");
	expect(() => check(client, [10107])).toThrow("still loading");
});

it("blocks every asset when the page and selected networks differ", () => {
	const client = clientWith("Mainnet", all);
	for (const asset of [0, 110000, 10107])
		expect(() => assertMarketsReady(client, "mainnet", "testnet", [asset])).toThrow("network changed");
});
