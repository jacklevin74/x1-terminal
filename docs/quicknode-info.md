# Mainnet read routing

Routing is off by default. Without `X1_INFO_PROXY=true`, the browser reads only from Hyperliquid and `/api/hl/info` answers 404. An existing QuickNode secret does not turn it on.

## Two kinds of read

| Client | Used for | Sources |
|---|---|---|
| `info` (default) | Close-now, prices, market metadata, asset ids, approvals, Auto Trader checks, withdrawals | Hyperliquid directly. A 429 fails at once. |
| `displayInfo` | Candles, trade history, rewards, portfolio pages | Owner's node, then QuickNode, then Hyperliquid |

Display results use separate cache keys, so they never reach trading code. Orders, cancellations, signatures, testnet and WebSocket subscriptions are unchanged. Do not use `displayInfo`, or `useInfo` with `display: true`, for a value that feeds an order.

The server tries the first two sources. The browser does the last step itself, so Hyperliquid sees the user's own address and rate limit. The accepted read types are listed in `api/hl/info.js`. Price and market metadata reads (`allMids`, `meta`, `metaAndAssetCtxs`) and `l2Book` are refused.

## Server settings

| Variable | Meaning |
|---|---|
| `X1_INFO_PROXY` | `true` enables routing. Needed at build time (browser) and run time (handler). Export it for the build: Vite does not read it from `.env`. |
| `HL_NODE_INFO_URL` | Full URL of the owner's node read gateway, ending in `/info`. `http` or `https`. |
| `QUICKNODE_HL_INFO_URL` | Full mainnet QuickNode URL ending in `/info`. If unset, `HYPERLIQUID_EVM_RPC_URL` is used with its final `/evm` replaced. |
| `X1_INFO_TRUST_PROXY` | `true` only behind your own proxy that overwrites `X-Real-IP`. Otherwise all its users share one limit. |

Keep them out of `VITE_` variables. The browser build contains only the on/off switch.

If the node is unset, QuickNode becomes the first source. If the node fails or does not serve a read type, that type goes to QuickNode for 30 seconds before the node is tried again. The handler cannot tell a lagging node from a current one, so monitor the node's sync.

## Owner steps before enabling

1. Give the server that runs the handler a private route to the node gateway. The gateway is IP-restricted plain HTTP, and standard Vercel functions have no fixed address to allow. Use a private network, a tunnel, or a host you can allow-list. Do not open the node publicly.
2. Check which listed read types the gateway serves, and that it returns an error rather than an empty result for the others.
3. Set a QuickNode spending limit and an edge rate limit. The handler allows 120 requests per minute per address per instance, which is not a global cap. The `Origin` check stops other websites, not scripts.
4. Accept that the node, QuickNode and the host see the queried account addresses.
5. Set the variables above, rebuild, and check in browser developer tools that `candleSnapshot` posts to `/api/hl/info` successfully.

To turn it off, unset `X1_INFO_PROXY` and rebuild.

## Self-hosting

Serve `api/hl/info.js` at `/api/hl/info`. It works with a plain Node server. The proxy in front must pass the public host and client address:

```nginx
location = /api/hl/info {
	proxy_pass http://127.0.0.1:PORT;
	proxy_set_header Host $http_host;
	proxy_set_header X-Real-IP $remote_addr;
}
```

A static site without the handler must leave `X1_INFO_PROXY` unset.

## Limits and recovery

A proxy failure falls back to Hyperliquid and pauses the proxy in that tab for at least 30 seconds. After a Hyperliquid 429, display reads in that tab share a cooldown of at most 60 seconds. One read waits at most 10 seconds for it, then fails with the rate-limit error.

`pnpm test` covers the handler, the transport and the terminal.
