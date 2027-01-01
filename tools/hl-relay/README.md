# Hyperliquid testnet execution relay

This experiment compares three ways to submit the same kind of signed order. The terminal and its production routing are unchanged.

- **http** uses native fetch with connection reuse to the testnet exchange endpoint.
- **ws** posts actions over one persistent testnet WebSocket from the client.
- **relay** sends a signed payload over loopback HTTP, optionally forwarded through SSH, to a separate process with its own persistent testnet WebSocket. The relay runs on Node.js built-ins and never receives the signing key.
- **upstream** measures the WebSocket portion of the relay path on the relay host. This interval is included in **relay**.

## Run

Use Node.js 22.15+ on both hosts, a trusted SSH host entry, and port 18782 free on loopback. Run from this directory.

```sh
npm ci --ignore-scripts
npm test
node run.mjs local 10 > local.json
node run.mjs user@host 100 > remote.json
```

The runner generates a temporary bearer token and starts the relay on 127.0.0.1. In remote mode it passes the source to Node through SSH and the token over standard input. It installs no packages or services remotely. The relay closes when its input ends and has a ten-minute lifetime limit. Keep both endpoints private. The relay binds to testnet only and accepts a single order per payload with X1's default builder and fee of 50 tenths of a basis point (0.05%). This is a benchmark harness, not a general-purpose proxy.

## What the numbers measure

The client creates a fresh unfunded account in memory, signs BTC IOC buy orders with the terminal's SDK version and a 20-second expiration, and checks that the exchange rejection identifies that signer. Each request has a fresh nonce. Timings start after signing and end after decoding the response. Three full warm-up rounds precede the measured rounds. Each round rotates the first route, with only one request outstanding across all routes. The output includes raw milliseconds and nearest-rank p50, p95, and p99. Use the same client location when comparing hosts.

The benchmark measures the path to an exchange rejection. It cannot measure matching, queue priority, slippage, successful order latency or fee collection. No existing wallet, API key, approval, funding or production endpoint is needed. Do not fund the generated address. A changed rejection, unexpected acceptance, transport failure or ambiguous result aborts the run.

## Failure handling

The relay limits authenticated requests to 120 per rolling minute and caps concurrent upstream requests at eight. Identical submissions with the same signature and nonce share one result until expiry. This cache exists only within the current process. Changed payloads with the same signature and nonce are rejected. The exchange verifies signatures. The relay checks envelope shape and does not provide user-level authorization.

An exchange response, including a rejection, has state `answered`. Local refusal before forwarding is `unsent`. If the socket drops after sending, the response is malformed or the deadline passes, the outcome is `unknown`. A client timeout is also ambiguous. The harness never automatically retries or switches transports. A live system would need durable deduplication, client order IDs, order-status reconciliation, per-user access controls, and recovery for future requests after disconnects.

## Measured results, 2026-12-31 HST

Client Node 24.9.0, node01 Node 22.24.0. Milliseconds, excluding warm-ups. The second run kept the relay on the client host as a control. See [per-round samples](measurements.csv).

| Run | Route | p50 | p95 | p99 |
| --- | --- | ---: | ---: | ---: |
| Remote, 100 rounds | Direct HTTP | 204.5 | 292.0 | 471.4 |
| Remote | Direct WS | 193.2 | 272.4 | 477.8 |
| Remote | Via node01 and SSH | 307.6 | 335.3 | 628.4 |
| Remote | Upstream portion only | 161.0 | 162.7 | 171.4 |
| Local, 40 rounds | Direct HTTP | 204.4 | 319.8 | 328.4 |
| Local | Direct WS | 193.6 | 261.3 | 279.0 |
| Local | Via local relay | 197.8 | 259.1 | 291.3 |
| Local | Upstream portion only | 194.4 | 254.5 | 287.3 |

Direct WS beat direct HTTP in 74 of 100 remote-run rounds. The node01 relay beat direct WS in only three. The median of each relay round trip minus its upstream portion was 146.6 ms via SSH. This includes network travel, forwarding, and local processing. The SSH transport and this client location limit generalization to other deployments. The tail estimates are noisy, especially p99 in the smaller run.

The first long run stopped after 70 completed rounds when the relay reported an unsent request. We added heartbeat messages and signer checks and restarted from scratch. Only the two complete runs appear here. All 420 measured replies identified the expected unfunded signer. The sockets reported code 1006 during teardown after replies were collected. There were no automatic retries.

Keep production routing unchanged. Direct WS is the next candidate for an opt-in funded testnet comparison against HTTP, measuring accepted orders, cancellations, and builder attribution separately.
