# Mainnet read routing

X1 sends selected public HyperCore reads to the same-origin POST route `/api/hl/info`. The route forwards JSON to QuickNode over HTTPS. It accepts market snapshots, candles, portfolio and account history, balances, subaccounts and open orders. The exact allowed request types and fields are in `api/hl/info.js`. The route receives the queried public address for account reads. Responses use `Cache-Control: no-store`.

Order submission, cancellations, signatures, builder fees, trading authorization checks, testnet, and WebSocket subscriptions retain their original direct routes.

## Deployment

1. Set the server secret `QUICKNODE_HL_INFO_URL` to the full mainnet QuickNode URL ending in `/info`. Alternatively, the handler accepts the existing server secret `HYPERLIQUID_EVM_RPC_URL` and replaces its final `/evm` with `/info`. Keep both out of VITE-prefixed variables.
2. Vercel enables the route when a secret is present at build time. Make it available at runtime too. On a static host, serve the same handler at `/api/hl/info` and set `X1_INFO_PROXY=true` during the frontend build. A static site without the handler should leave the switch unset.
3. In browser developer tools on mainnet, verify a successful POST for `candleSnapshot` to `/api/hl/info`. The request URL should contain no token. To disable routing, build with `X1_INFO_PROXY=false`.

## Limits and recovery

QuickNode usage is shared across clients. The handler has a best-effort per-instance cap of 120 requests per IP per minute. Configure a provider spending limit or edge rate limit for a global cap. A proxy failure triggers direct browser fallback and pauses proxy use in that tab for at least 30 seconds. Direct Hyperliquid 429s cause a shared delay for reads in that tab and network, followed by staggered retries. The transport retries each direct read once and respects Retry-After when available. Writes never enter this queue.

Run `node --test scripts/hl-info.test.js`, `pnpm --filter @hypeterminal/hl-react exec vitest run src/info-transport.test.ts` and `pnpm test` to check routing and regressions.
