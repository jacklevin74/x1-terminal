# EC2 copybot settings API: controlling live followers from X1 Terminal

Status: **design document, nothing in it is deployed by this PR.** Every section, endpoint and table is marked
**EXISTS TODAY** (verified in code or on the host, read-only) or **PROPOSED** (not built). Times are HST.
Addresses are shortened: Smurf `0xf2a6…7ef6`, Auto Trader `0x35ac…d802`.

## 1. Summary

The live copy trading for **Smurf** (`0xf2a6…7ef6`, signer account `smurf`) and **Auto Trader**
(`0x35ac…d802`, signer account `moodring`) runs on EC2 in `copybot-35ac.service`. That engine reads its
follower rows from an **EC2-local** Postgres database (`copybot_35ac`). X1 Terminal's Auto Trader UI writes to
the wxnt `/api/copybot` backend, which stores rows in **Neon**. The EC2 engine does not read Neon, so a
market, leverage or pause change made in the UI today does **not** reach live trading for these two accounts.

**Is there an EC2 HTTP API to write settings? No.** Nothing on EC2 accepts a settings, pause, resume, flatten
or scope change over HTTP today. What exists:

| Capability | Status | How |
|---|---|---|
| Change settings / pause / resume / flatten of an EC2 follower | **EXISTS TODAY** (operator only) | `deploy/ec2/copybot-35ac/control.js` on EC2, one transaction + `cb_audit` row per change |
| Pin a new signer agent on an EC2 follower | **EXISTS TODAY** (operator only) | `control.js set-agent`, only while paused |
| Read status / settings / last plan over HTTP | **EXISTS TODAY** on the host, **not reachable publicly** | `copybot-35ac-status.service`, loopback only, Auto Trader only |
| wxnt `/api/copybot?op=status` reading EC2 instead of Neon | **PROPOSED** (open wxnt PR #65, not merged) | server-side HMAC proxy to the status API |
| Transport template (Vercel function → CloudFront → Caddy → loopback service, proxy HMAC, owner EIP-712) | **EXISTS TODAY** | `api/ec2-keys.js` + `x1-ec2-keys.service` (`tools/ec2-key-registrar`) |
| Per-account signal scope (extra coins per master) | **EXISTS TODAY**, hardcoded | `ACCOUNT_SCOPE` in `copybot/signal.js`, needs a restart to change |
| Settings write HTTP API on EC2 | **PROPOSED** | this document, §4 |
| DB-driven signal scope, hot-reloaded each cycle | **PROPOSED** | §4.7, §7 |
| X1 Terminal routing EC2-served masters to the new API | **PROPOSED** | §8 |

Until the proposed pieces exist, the only way to change live behaviour for Smurf or Auto Trader is an operator
running `control.js` on EC2 (settings and state) or a code change plus a restart (signal scope).

## 2. Architecture

### 2.1 Today (EXISTS TODAY)

```
X1 Terminal UI ──▶ same-origin /api/copybot (vercel.json rewrite) ──▶ wxnt Vercel function
                   (api/_lib/copybot.js) ──▶ Neon cb_followers / cb_audit / cb_nonces
                                                     ╳ (not read by the EC2 engine)
Operator shell on EC2 ──▶ control.js ──▶ copybot_35ac.cb_followers + cb_audit
copybot-35ac.service (cycle-db.js) ◀── reads cb_followers at every cycle start
                     ──▶ writes last_cycle, last_plan, day, day_start, cb_cycles, cb_balances, cb_audit_events, cb_fills
                     ──▶ policy-signer Lambda (signing only; no keys on EC2 or in the DB)
copybot-35ac-status.service (loopback, SELECT-only role) ◀── no public route yet
```

- Cycle gap is 5 minutes (`COPYBOT_CYCLE_GAP_MS=300000` drop-in; the base unit in git says 20 minutes).
- Tables (`deploy/ec2/copybot-35ac/db.sql`, no key columns): `cb_followers(master PK, owner, agent,
  valid_until, settings jsonb, state, created, updated, last_cycle, source, last_plan jsonb, day, day_start)`
  with `state IN ('active','paused','flatten-requested')`, `cb_cycles`, `cb_balances`, `cb_audit`,
  `cb_audit_events` (hash-chained engine events), `cb_fills`.

### 2.2 Target (PROPOSED)

```
Browser (X1 Terminal)
  │  same-origin  /api/ec2-copybot?op=…&addr=0x…        (owner EIP-712 in x-auth on writes)
  ▼
Vercel function api/ec2-copybot.js   — no DB, no AWS; HMAC-signs each request with
  │                                    EC2_COPYBOT_PROXY_SECRET (never sent to the browser)
  ▼  HTTPS
CloudFront (existing distribution, caching disabled, adds origin-verify header)
  ▼
Caddy on EC2 — new route /api/ec2-copybot (origin-verify gate, strips the header)
  ▼  loopback
copybot-35ac-control.service (NEW unit)
  │  role copybot_control_rw: SELECT on follower/cycle/balance/audit tables,
  │  UPDATE(settings, state, updated) on cb_followers, INSERT on cb_audit,
  │  read/write on cb_signal_scope and cb_api_nonces. Never signs, never trades, no key access.
  ▼
copybot_35ac (EC2-local Postgres) ──▶ copybot-35ac.service picks the change up next cycle
```

**Source of truth:** for masters served by EC2, `copybot_35ac.cb_followers` is authoritative. Neon rows for
those masters become read-only history (§10). Other followers stay on Neon and the wxnt API unchanged.

**Routing:** an explicit allow-list of EC2-served masters (`EC2_COPYBOT_MASTERS`, on the Vercel side and in
the service) decides which API a master uses. No guessing from status responses.

### 2.3 New service or extend the status service? Recommendation: new unit

| Option | For | Against |
|---|---|---|
| **A. New `copybot-35ac-control.service`** (recommended) | Status service keeps its guarantee "never writes" (SELECT-only role, `default_transaction_read_only`, sandbox). Write path has its own role, secret, rate limits, logs and kill switch (`systemctl stop`). Read traffic cannot exhaust write capacity. | One more unit, secret and Caddy route. |
| B. Add a write role to `copybot-35ac-status.service` | One process, one route. | Breaks the read-only design reviewed in hl-ws #276; one bug exposes writes; the 10 s read cache and write consistency mix. |

Shared code (proxy HMAC verifier, `buildStatus`, `scrub`) is imported from `status-api.js` rather than copied.
The new service also serves the read endpoints (§4.1–4.2), so the UI talks to one API; the existing status
service stays for wxnt's `/autotrader-feed`.

## 3. Authentication and authorization (PROPOSED)

Two independent layers. Both must pass.

### 3.1 Transport: proxy HMAC (same scheme as EXISTS TODAY in ec2-keys and status API)

- `X-Proxy-Ts`: epoch ms, 13 digits, `|now − ts| ≤ 60 s`.
- `X-Proxy-Auth = hex(HMAC-SHA256(secret, method + "\n" + pathAndQuery + "\n" + ts + "\n" +
  hex(sha256(body))))`.
- Each `(ts, mac)` is accepted once (120 s replay cache, fail closed when full).
- Two secrets, like ec2-keys: Production and Preview. The secret that verifies decides the tier. Preview tier
  is **read-only** (status, settings, scope, audit, universe, nonce).
- Secret loaded with systemd `LoadCredential`; never logged, never returned, never in the browser bundle.
- Origin check after the HMAC (production origins vs preview pattern), as in
  `tools/ec2-key-registrar/src/app.js`.

### 3.2 Owner authorization: EIP-712 envelope (reuse X1CopyBot/1)

Reuse the domain and types the UI already signs (`apps/terminal/src/lib/auto-trader/api.ts`
`AUTH_DOMAIN`/`AUTH_TYPES`, same as wxnt `api/_lib/copybot.js`), so `signedCall()` works unchanged except for
the base URL:

```ts
domain = { name: "X1CopyBot", version: "1" }
Request = { action: string, target: address, nonce: string, timestamp: uint64, bodyHash: bytes32 }
// header  x-auth: {"nonce":"<32 hex>","timestamp":<ms>,"signature":"0x…"}
// bodyHash = keccak256(exact raw JSON body bytes)
```

Server rules:

| Rule | Value |
|---|---|
| `action` | must equal the op (`settings`, `pause`, `resume`, `flatten`, `scope`) |
| `target` | must equal `addr` (the follower master) |
| `nonce`, `timestamp`, `bodyHash` | nonce from `GET nonce`, single use, 5 min TTL (`cb_api_nonces`); ±120 s; recomputed over raw bytes |
| Recovered signer | must equal `cb_followers.owner` of that row (lowercase compare) |

Sub-accounts: Auto Trader `0x35ac…d802` is a sub-account; its row's `owner` is the main account and `master`
is the sub-account. The signer must be the **owner**, as stored on the EC2 row. The service does **not** need
a live Hyperliquid `subAccounts` lookup (wxnt does one) because ownership was verified when the row was
imported and is not writable through this API. Smurf is a main account: `owner == master`.

Domain note: the wxnt nonce response also carries `serverPubKey`, `builder` and `minFee`, and `getNonce()`
refuses to proceed unless they match. The new nonce endpoint returns the same fields (`builder` and `minFee`
as constants, `serverPubKey` as a fixed placeholder or the UI gets a variant of `getNonce()` that skips it;
decision in §11). It never asks for or accepts a sealed key: registration stays out of scope.

### 3.3 Operator automation (PROPOSED, separate scope)

For scripts (for example a scheduled scope change), a separate credential: an operator EIP-712 key held
outside the browser, listed in the service config with an explicit op allow-list (`pause`, `settings` only;
never `flatten` or `scope` without a human). Audited with `who = operator:<label>`. `control.js` remains the
break-glass path on the host.

### 3.4 Rate limits (PROPOSED; numbers start from ec2-keys)

| Limit | Value | Key |
|---|---|---|
| Unauthenticated / failed proxy auth | 120 / min | CloudFront-seen peer |
| All requests | 30 / min | browser IP (from the proxy, trusted only after the HMAC) |
| Reads (`status`, `settings`, `scope`, `audit`, `universe`); `nonce` | 60 / min; 20 / min | browser IP + master; browser IP |
| `settings`; `pause`/`resume`; `scope`; `flatten` writes | 10/min and 60/h; 6/min; 6/h; 2/h | master |
| Any write, failed owner signature | 10 / 10 min, then 15 min block | master |

## 4. Endpoints (PROPOSED unless marked)

All routes: `/api/ec2-copybot?op=<op>&addr=<master>`, same query shape as `/api/copybot`, so `endpoint()` in
`api.ts` needs only a different base. JSON in and out, `Cache-Control: no-store`, body limit 8 KiB, unknown
query params → 400. Every write body may carry:

- `expectedUpdated` (number, ms): must equal `cb_followers.updated`, else `409 ERR_CONFLICT`. The GET
  responses also return it as `ETag: "u-<updated>"`; `If-Match` is accepted as an alternative.
- `idempotencyKey` (string, 16–64 chars `[A-Za-z0-9_-]`): the same key + same `bodyHash` within 24 h returns
  the stored response; same key + different body → `409 ERR_IDEMPOTENCY`.

### 4.0 Endpoint list

| Method | op | Auth | Purpose |
|---|---|---|---|
| GET | `nonce` | proxy | single-use nonce + EIP-712 domain/types |
| GET | `status` | proxy | effective state: row, last plan, cycles, balance, pickup state |
| GET | `settings` | proxy | stored settings + `updated` |
| POST | `settings` | proxy + owner | patch settings |
| POST | `pause` | proxy + owner | `state → paused` |
| POST | `resume` | proxy + owner | `state → active` |
| POST | `flatten` | proxy + owner + `confirm` | `state → flatten-requested` |
| GET | `scope` | proxy | per-account signal scope: stored + effective |
| POST | `scope` | proxy + owner | add/remove scope coins |
| GET | `audit` | proxy | paginated `cb_audit` for this master |
| GET | `universe` | proxy | valid markets for this master |

### 4.1 GET status

Superset of the route that **EXISTS TODAY** on the status service (`GET /api/autotrader-status?addr=`,
loopback only): its `buildStatus()` shape (which matches wxnt `op=status`), plus `pickup` (§7), `scope`, `warnings`:

```json
{
  "registered": true, "servedBy": "ec2", "master": "0x35ac…d802", "owner": "0x…(main)",
  "isSubaccount": true, "state": "active",
  "settings": { "include": ["BTC","ETH","SOL","ZEC","NEAR","XRP","xyz:BRENTOIL","xyz:MU","xyz:INTC"],
                "exclude": [], "leverage": 5, "targetLev": 1.5, "killPct": 0.1,
                "maxDeltaUsd": 1000, "minOrderUsd": 500,
                "closeRemovedPositions": true, "closeMarkets": ["xyz:NVDA","xyz:SKHX"] },
  "updated": 1764630000000, "lastCycle": 1764630180000, "dryRun": false, "signer": "policy",
  "plan": {
    "cycle_ts": 1764630180000, "live": true, "dryRun": false, "equity": 10234.5, "target_lev": 1.5,
    "k": 0.82, "held_neutrals": 1204.59, "gross_before_cap": 16100.2, "gross_after_cap": 15351.7,
    "skip": null, "sendNote": null, "signer": "moodring", "orders": [],
    "rows": [ { "coin": "BTC", "market": "BTC", "score": -13, "weight": 0, "current_usd": -1204.59,
                "target_usd": -1204.59, "gap_usd": 0, "action": "HOLD (neutral)",
                "reason": "Neutral hold: position untouched, target equals current, gap $0" } ]
  },
  "cycles": [ { "ts": 1764630180000, "state": "active", "equity": 10234.5, "nOrders": 0 } ],
  "balance": { "equity": 10234.5, "marginUsed": 2100.0, "upnl": 35.2, "nPositions": 6 },
  "pickup": { "status": "applied", "savedAt": 1764630000000, "appliedCycleTs": 1764630180000,
              "nextCycleEta": 1764630480000, "warmup": false },
  "scope": { "effective": ["xyz:SOXL","xyz:XYZ100","xyz:SKHX","xyz:SNDK","xyz:AAPL"] },
  "warnings": [], "generatedAt": 1764630200000
}
```

(Numbers above are illustrative, not observed values.) Key-like fields are scrubbed with the status service's
`scrub()`. Cache: 10 s per master, bypassed for the requesting owner for 30 s after one of their writes so the
UI sees its own change.

### 4.2 GET settings

Returns `{ "master", "settings", "updated", "state" }` for the row (`ETag: "u-<updated>"`).

### 4.3 POST settings (patch)

Request body (all fields optional; absent = unchanged; `null` = clear where allowed):

```json
{
  "patch": {
    "include": ["BTC","ETH","SOL","xyz:GOLD"], "exclude": [],
    "leverage": 3, "targetLev": 1.5, "killPct": 0.1, "maxDeltaUsd": 1000, "minOrderUsd": 500,
    "closeRemovedPositions": true, "removedMarkets": ["xyz:INTC"]
  },
  "expectedUpdated": 1764630000000,
  "idempotencyKey": "ui-7f3c2a91d0b84e55"
}
```

Response:

```json
{
  "ok": true, "master": "0xf2a6…7ef6",
  "before": { "leverage": 5, "include": ["…"] }, "after": { "leverage": 3, "include": ["…"] },
  "updated": 1764630300000, "auditId": 1234, "requestId": "r-01HF…",
  "pickup": { "status": "pending", "nextCycleEta": 1764630480000 },
  "warnings": [ { "code": "WARN_OUT_OF_SCOPE", "coins": ["xyz:FOO"],
                  "message": "Enabled but not in this account's signal scope: no target will be computed." } ]
}
```

Fields the API refuses in `patch`: `closeMarkets` (server-derived, see §5.5), `agent`, `owner`, `master`,
`valid_until`, `state`, any unknown key (`400 ERR_FIELD`). `flowPct`, `sizeBy` and `maxDeltaEqPct` exist in
wxnt `clean()` but are not in v1 of this API (§11).

### 4.4 POST pause / resume

Body: `{ "expectedUpdated": …, "idempotencyKey": "…" }`.
Response: `{ "ok": true, "state": "paused", "updated": …, "auditId": …, "pickup": { "status": "pending" } }`.
`resume` is refused while the state is `flatten-requested` (`409 ERR_FLATTENING`), same rule as `control.js`.

### 4.5 POST flatten (dangerous)

Body must contain `"confirm": "FLATTEN <first6>…<last4>"` matching the master, plus `expectedUpdated`. The
owner signs this body like any other. The engine sends reduce-only closes for the managed markets on the next
cycle, then sets `paused`. Response includes `"pickup": { "status": "pending" }`; the UI keeps showing
"closing" until `state = paused` and `lastCycle ≥ request time` (same check as `signedCall()` today).

### 4.6 GET nonce

```json
{ "nonce": "9f2c…(32 hex)", "domain": { "name": "X1CopyBot", "version": "1" },
  "types": { "Request": ["…same five fields as §3.2…"] },
  "builder": "0x95e1…6c1a", "minFee": 50, "expiresAt": 1764630600000 }
```

### 4.7 GET / POST scope (per-account signal scope)

Replaces the hardcoded `ACCOUNT_SCOPE` (§5.2, §7.3).

GET response:

```json
{
  "master": "0xf2a6…7ef6",
  "legacyUniverse": ["BTC","ETH","SOL","HYPE","ZEC","NEAR","XRP","xyz:GOOGL","xyz:NVDA",
                     "xyz:BRENTOIL","xyz:GOLD","xyz:MU","xyz:INTC"],
  "stored":    ["xyz:SOXL","xyz:XYZ100","xyz:SKHX","xyz:SNDK","xyz:AAPL"],
  "effective": ["xyz:SOXL","xyz:XYZ100","xyz:SKHX","xyz:SNDK","xyz:AAPL"],
  "unscored": [], "engineScopeTs": 1764630180000, "updated": 1764626400000
}
```

- `stored`: the row in `cb_signal_scope`.
- `effective`: what the engine used in the last cycle (`last_plan.scope`, new field written by the engine).
  Differs from `stored` until the next cycle picks the change up.
- `unscored`: scope coins for which the signal had no score row in the last cycle (the engine silently skips
  them today).

POST body:

```json
{ "add": ["xyz:TSLA"], "remove": ["xyz:AAPL"], "expectedUpdated": 1764626400000,
  "idempotencyKey": "ui-…" }
```

Response: `{ "ok": true, "before": [...], "after": [...], "auditId": …, "pickup": {"status":"pending"},
"warnings": [...] }`. Removing a scope coin that is in `include` and has an open position adds
`WARN_SCOPE_REMOVE_OPEN` (§5.5).

### 4.8 GET audit

`?op=audit&addr=0x…&before=<id>&limit=50` (limit ≤ 200). Newest first, filtered by master:

```json
{ "items": [ { "id": 1234, "ts": 1764630300000, "who": "0xf2a6…7ef6", "via": "x1-terminal",
               "act": "settings", "ok": true, "requestId": "r-01HF…",
               "before": { "settings": { "leverage": 5 } }, "after": { "settings": { "leverage": 3 } },
               "rowHash": "…" } ],
  "next": 1200 }
```

`cb_audit` has no `master` column today. PROPOSED: add `master text` (nullable, indexed) and fill it on every
new write; for older rows filter on `before`/`after` content is not reliable, so the UI labels history before
the migration as "operator changes (not filterable)". Operator `who` values (OS user names) are shown as
`operator`.

### 4.9 GET universe

```json
{
  "master": "0x35ac…d802",
  "markets": [ { "coin": "BTC", "source": "universe", "hlListed": true },
               { "coin": "xyz:SOXL", "source": "scope", "hlListed": true } ],
  "scopeCandidates": ["xyz:TSLA"],
  "signerMarketLimit": null
}
```

`markets` = legacy `UNIVERSE` ∪ this master's effective scope, each checked against Hyperliquid perp metadata
(main dex + `xyz`). `scopeCandidates` = coins the score feed publishes that are not yet in scope (what a scope
add may choose from). `signerMarketLimit` is `null` because the signer policy has no per-market allow-list
(checked in hl-ws `signer/src/config.js`); if one is added later it is intersected here.

## 5. Validation (PROPOSED; rules marked "today" EXIST TODAY in the named file)

### 5.1 Field rules

| Field | Rule | Today |
|---|---|---|
| `leverage` | integer 1–5 and ≤ signer `maxLeverageSetting` | 1–5 in wxnt `clean()` and `control.js` |
| `targetLev` | number 0.5–5 or `null`; and book ≤ signer `maxGrossLev` (see 5.3) | 0.5–5 / null in both |
| `killPct` | `(0, 0.5]` | same in both |
| `minOrderUsd` | 10 ≤ x ≤ 100 000, and ≤ `maxDeltaUsd` when both set | wxnt only (`control.js` cannot set it) |
| `maxDeltaUsd` | `> 0` or `null`; **must be ≤ signer `maxOrderUsd`** (2 500) | `> 0` in both; signer limit only a `control.js` warning |
| `include` | `null` (= everything in scope) or array, 1–50 unique coins | array or null, entries < 20 chars |
| `exclude` | array (0–50); `null` normalized to `[]` | same |
| `closeRemovedPositions` | boolean | wxnt `close-removed-settings.js` |
| `removedMarkets` | transient; only markets selected before and deselected now | same file |
| `flowPct` | not in v1 (whole number 0–40 in wxnt) | wxnt only |

### 5.2 Coin format and membership

- Canonical names only: main-dex `BTC`, builder-dex `xyz:SYMBOL`. Prefilter regex (the wxnt /
  `close-removed-settings.js` one): `^(?:[a-zA-Z0-9_-]+:)?[a-zA-Z0-9][a-zA-Z0-9._-]*$`, length < 20.
  `control.js` today uses the stricter `^[A-Za-z0-9:]+$`.
- **Case-sensitive exact match** against `GET universe`. No case folding (`xyz:gold` is rejected, not fixed).
  Bare suffixes are rejected: `GOLD` is not `xyz:GOLD`, even though `close-removed-settings.js` `matches()`
  treats them as equal for removal checks.
- `include` entries outside legacy universe ∪ effective scope: **accepted with `WARN_OUT_OF_SCOPE`** by
  default (the engine ignores them), or rejected with `400 ERR_OUT_OF_SCOPE` when the body sets
  `"strictScope": true`. The UI always shows them as "enabled but out of scope". This is exactly the
  2026-12-01 gap: Smurf had five `xyz:` coins in `include` but no scope for them, so they got no target.
- Semantics, matching `strategyMarkets()` in hl-ws `copybot/executor.js`: base = legacy universe (or AT38
  markets for Auto Trader when that toggle is on) + scope coins that have a score row; then `include` (if not
  `null`) filters; then `exclude` removes. **Exclude wins.**

### 5.3 Signer policy caps (never raised through this API)

Caps live in the policy-signer Lambda config (hl-ws `signer/src/config.js`), outside this API's authority. The
service reads a copy (`signer-caps.json`, deployed with the service, checked against the signer config in CI)
and only validates against it.

| Signer account | Master | maxGrossLev | maxOrderUsd | maxLeverageSetting | maxOrdersPerMin | Source |
|---|---|---|---|---|---|---|
| `moodring` | Auto Trader `0x35ac…d802` | 2 | 2 500 | 5 | 120 | hl-ws #274 (draft in git) |
| `smurf` | Smurf `0xf2a6…7ef6` | 5 | 2 500 | 5 | 120 | hl-ws #277 (draft in git) |

Checks:

- `leverage ≤ maxLeverageSetting`, else `422 ERR_CAP`.
- Book leverage = `targetLev` if set, else `leverage`. If `book × 1.1 > maxGrossLev` → `422 ERR_CAP`
  (control.js only warns; the API refuses, because the signer would refuse the adds anyway). Example: Auto
  Trader `leverage 5, targetLev 1.5` passes (1.65 ≤ 2); removing `targetLev` there fails (5.5 > 2).
- `maxDeltaUsd` must be set and `≤ maxOrderUsd`, else `422 ERR_CAP` (a single add above the order cap is
  refused whole by the signer).
- Raising a cap is an owner + operator change to the signer stack, not an API call. The error body says so.

### 5.4 State and identity rules

- `agent`, `owner`, `master`, `valid_until`, signer mapping: not writable (`set-agent` stays an operator
  action in `control.js`).
- `settings` and `scope` writes while `state = flatten-requested` → `409 ERR_FLATTENING`.
- `resume` while `flatten-requested` → `409 ERR_FLATTENING`.
- Settings writes while `paused` are allowed (that is how an owner prepares a restart).
- Master not on the EC2 allow-list → `404 ERR_NOT_SERVED` (the UI then uses wxnt).

### 5.5 Warnings returned with a 200

| Code | When |
|---|---|
| `WARN_OUT_OF_SCOPE` | `include` has coins the engine will not trade for this master |
| `WARN_UNSCORED` | scope coin had no score row last cycle |
| `WARN_OPEN_POSITION_REMOVED` | a deselected or excluded coin has an open position and `closeRemovedPositions` is off: the position is **left alone** (not closed, no stops managed when `COPYBOT_SCOPE_MANAGED_COINS=1`) |
| `WARN_CLOSE_QUEUED` | `closeRemovedPositions` on and `removedMarkets` given: reduce-only closes queued next cycle |
| `WARN_CLOSE_NOT_READY` | close-removed requested but the engine does not run with `COPYBOT_CLOSE_REMOVED_READY=1` (value on EC2 not verified for this doc) |
| `WARN_SCOPE_REMOVE_OPEN` | a removed scope coin has an open position |
| `WARN_TARGET_LEV_DROPPED` | `targetLev: null` makes the book follow `leverage` |

Close-removed semantics (EXIST TODAY, hl-ws/wxnt `close-removed-settings.js`, `executor.js managedCoins()`):
the client sends `closeRemovedPositions: true` and transient `removedMarkets`. The server accepts only coins
that were selected in the stored settings (or already queued) and are not selected in the new ones, and stores
a server-derived `closeMarkets` queue (≤ 50). Clients can never write `closeMarkets`. The executor closes
queued markets reduce-only, only if `closeRemovedPositions === true` **and** the engine runs with
`COPYBOT_CLOSE_REMOVED_READY=1`. Reselecting a coin, or turning the flag off and saving, clears its intent.
Intents persist until cleared, so reopening a still-queued coin by hand causes another close. `control.js`
does not edit these two fields; it keeps whatever is stored. Example: Auto Trader currently has `closeMarkets:
["xyz:NVDA","xyz:SKHX"]`.

### 5.6 Approval classes (owner's standing rule)

Changes to leverage, score inputs, copybot or signer settings need explicit owner approval in the UI. Every
write goes through a confirmation step:

| Class | Ops / fields | UI confirmation |
|---|---|---|
| A. Risk | `leverage`, `targetLev`, `killPct`, `maxDeltaUsd`, `minOrderUsd` | before/after diff, resulting book leverage vs signer cap, "applies from next cycle (~HH:MM HST)" |
| B. Market selection | `include`, `exclude`, `closeRemovedPositions`/`removedMarkets` | diff + list of coins that will open, close, or be left alone |
| C. Scope (score inputs) | `scope` add/remove | diff + warning that it changes what the signal scores for this account; typed confirmation |
| D. State | `pause`, `resume` | one-click confirm with current state |
| E. Destructive | `flatten` | typed `FLATTEN 0xf2a6…7ef6`, positions list |

The owner's wallet signature is the approval record; the signed body contains the full patch.

## 6. Audit (PROPOSED, extends EXISTS TODAY)

Every write is **one transaction**: `SELECT … FOR UPDATE` the row, check `expectedUpdated`, validate,
`UPDATE`, `INSERT cb_audit`, `COMMIT` — the same pattern as `control.js run()`.

`cb_audit` row (existing columns `id, ts, who, act, ok, note, before, after, row_hash`; PROPOSED additions
`master`, `request_id`, `via`, `signer`, `nonce`, `body_hash`, `prev_hash`):

```json
{ "ts": 1764630300000, "who": "0xf2a6…7ef6", "via": "x1-terminal", "act": "settings", "ok": true,
  "master": "0xf2a6…7ef6", "request_id": "r-01HF…", "signer": "0xf2a6…7ef6",
  "nonce": "9f2c…", "body_hash": "0x…",
  "before": { "state": "active", "settings": { "…": "…" } },
  "after":  { "settings": { "…": "…" } },
  "prev_hash": "<row_hash of previous cb_audit row>", "row_hash": "sha256(canonical row)" }
```

- `row_hash` today = sha256 of the row JSON (control.js); PROPOSED adds `prev_hash` so API and CLI rows form
  one chain (control.js must be updated to write it too).
- Refused writes (auth OK, validation failed) are audited with `ok: false` and the error code; auth failures
  only go to the service log (no DB write from unauthenticated input).
- Signatures are never stored; only `body_hash` and the nonce.
- The UI reads history with `GET audit` (§4.8): "Change history" list with who, when (HST), via (`x1-terminal`
  / `operator`), and a before/after diff.

## 7. Pickup and effective state

### 7.1 Engine timing (EXISTS TODAY)

- The engine reads `cb_followers` at the **start** of each cycle. A change saved during a cycle applies from
  the next one: worst case ≈ 5 min gap + one cycle's run time.
- After a restart, the first healthy cycle is **warmup**: stops only, no opens, closes or flatten. A restart
  therefore delays any change by one more cycle.
- `ACCOUNT_SCOPE` is read at module load, so a scope change needs a restart today.

### 7.2 Saved / pending / applied (PROPOSED, computed by the service)

| `pickup.status` | Condition |
|---|---|
| `saved` | write committed, response returned (instant) |
| `pending` | `updated > last_plan.cycle_ts` (no cycle has run since the change) |
| `applied` | `last_plan.cycle_ts ≥ updated` and `last_plan.settingsRev == updated` (new field the engine copies from the row it read) |
| `warmup` | last cycle ran in warmup: show "restart warmup, changes apply next cycle" |
| `stale` | `now − lastCycle > 3 × cycle gap`: engine not cycling; show an alert, do not claim "pending" forever |

`nextCycleEta = lastCycle + cycle gap` (shown as HST time). Without `settingsRev` the service falls back to
comparing timestamps only.

### 7.3 What the UI shows from the last plan

- Per market row: `market`, `score`, `weight`, `current_usd`, `target_usd`, `gap_usd`, `action`, `reason` (the
  existing `target-preview-table.tsx` already renders these).
- Plan header: `cycle_ts`, `equity`, `target_lev`, `k`, `held_neutrals`, `gross_before_cap`,
  `gross_after_cap`, `orders` count, `signer`, `live` / `dryRun` badge.
- `skip` (e.g. `paused`, `equity < min`, `builder fee not approved`) and `sendNote` shown verbatim as the
  reason nothing was sent.
- Scope: `effective` vs `stored` (§4.7) and "enabled but out of scope" chips on the market list.

### 7.4 Polling and caching

| What | Interval |
|---|---|
| `status` while active | 15 s (today the UI polls wxnt every 5 s; the EC2 data changes once per cycle) |
| `status` while paused | 30 s (same as today) |
| `status` after a write | 5 s until `applied` or 2 cycles, then back to normal |
| `scope`, `universe` | on open of the markets modal, 5 min cache |
| `audit` | on open of the history panel, no polling |
| Service cache | 10 s per master for `status`, bypassed after the owner's own write |

## 8. X1 Terminal integration plan (PROPOSED)

### 8.1 Files today (EXISTS TODAY) that hit the Neon-backed wxnt API

| File | What |
|---|---|
| `vercel.json` | rewrite `/api/copybot` → wxnt `/api/copybot` |
| `apps/terminal/vite.config.ts` | dev proxy `/api/copybot` → wxnt |
| `apps/terminal/src/config/auto-trader.ts` | `AUTO_TRADER_API` (`/api/copybot` unless `VITE_COPYBOT_API`), `AUTO_TRADER_DEFAULTS` |
| `apps/terminal/src/config/security-headers.ts` | CSP origin derived from `AUTO_TRADER_API` |
| `apps/terminal/src/lib/auto-trader/api.ts` | `endpoint()`, `getNonce()`, `signedCall()` (register/settings/pause/resume/flatten/remove), `getStatus()` |
| `apps/terminal/src/lib/auto-trader/hooks.ts` | `useAutoTraderStatus` (5 s / 30 s poll), `useAutoTraderMutation` |
| `apps/terminal/src/hooks/use-auto-trader.ts` | `saveSettings`, pause/resume/remove for the trade panel |
| `apps/terminal/src/components/trade/auto/*` | `auto-trade-panel`, `auto-settings-form`, `auto-markets-modal`, `auto-start-modal`, `auto-status-card`, `auto-confirm-modal`, `trade-mode-switch` |
| `apps/terminal/src/components/auto-trader/*` | `/API` page: `auto-trader-panel`, `settings-card`, `status-card`, `forecast-preview`, `target-preview-table` |

wxnt endpoints used: `GET op=nonce`, `GET op=status`, `POST op=register|settings|pause|resume|flatten|remove`
(all Neon). wxnt `GET op=settings` exists but the terminal does not call it.

### 8.2 Changes

| File | Change |
|---|---|
| `api/ec2-copybot.js` (new) | Same-origin proxy modeled on `api/ec2-keys.js`: op allow-list, `addr` required and on `EC2_COPYBOT_MASTERS`, body cap 8 KiB, JSON content type, same-origin/CSRF check, HMAC sign, forward `x-auth` (≤ 1 KiB), 20 s timeout, never retries a POST, maps upstream errors to the stable codes. |
| `vercel.json` | `functions["api/ec2-copybot.js"].maxDuration = 30`. No rewrite needed (it is a function, not an external rewrite). |
| `apps/terminal/vite.config.ts` | dev proxy `/api/ec2-copybot` → deployed function (reads only, like ec2-keys). |
| `apps/terminal/src/config/auto-trader.ts` | `EC2_COPYBOT_API = "/api/ec2-copybot"`, `EC2_COPYBOT_MASTERS` (from `VITE_EC2_COPYBOT_MASTERS`), `autoTraderApiFor(master)` returning the EC2 API only when the master is listed **and** the per-master flag is on. |
| `apps/terminal/src/lib/auto-trader/api.ts` | `endpoint()` accepts `/api/ec2-copybot`; `signedCall()` uses `autoTraderApiFor(master)`; new `getSettings`, `patchSettings`, `getScope`, `patchScope`, `getAudit`, `getUniverse`; `flatten` sends `confirm`; pass `expectedUpdated` and `idempotencyKey`. `register` and `remove` are refused for EC2 masters ("operator action"). |
| `apps/terminal/src/lib/auto-trader/types.ts` | `pickup`, `scope`, `servedBy`, warning and error code types; `AutoTraderAction` adds `scope`. |
| `apps/terminal/src/lib/auto-trader/hooks.ts` | poll intervals per §7.4; `useAutoTraderScope`, `useAutoTraderAudit`, `useAutoTraderUniverse`. |
| `components/trade/auto/auto-markets-modal.tsx` | list from `GET universe`; chips: in scope / out of scope / unscored / has position; scope add/remove section (class C confirmation). |
| `components/trade/auto/auto-settings-form.tsx` | cap hints from signer caps; refuse locally what the API refuses (`maxDeltaUsd ≤ 2 500`, book ≤ gross cap). |
| `components/trade/auto/auto-trade-panel.tsx`, `auto-status-card.tsx` | saved / pending / applied / warmup / stale badge, next cycle time (HST), `live`/`dryRun`, `skip`/`sendNote`. |
| `components/trade/auto/auto-confirm-modal.tsx` | before/after diff for classes A–E. |
| `components/auto-trader/*` | same changes for the `/API` page. |

Env var names (values never in git or the browser):

| Name | Where | Purpose |
|---|---|---|
| `EC2_COPYBOT_URL` | Vercel (server) | HTTPS base of the CloudFront distribution |
| `EC2_COPYBOT_PROXY_SECRET` | Vercel (server), Production and Preview differ | proxy HMAC |
| `EC2_COPYBOT_MASTERS` | Vercel (server) | allow-list enforced by the function |
| `VITE_EC2_COPYBOT_MASTERS` | build | which masters the UI routes to EC2 |
| `VITE_EC2_COPYBOT_FLAGS` | build | per-master `read` / `write` flag (e.g. `0x35ac…:read`) |

### 8.3 Feature flag per master

`off` → wxnt (today). `read` → status, scope, audit from EC2; write buttons disabled with "changes are applied
by the operator". `write` → full EC2 path; wxnt is not called for that master at all.

### 8.4 Tests (no live calls)

- Unit: `api/ec2-copybot.js` (op allow-list, address check, CSRF, body cap, MAC matches the EC2 verifier with a
  throwaway secret, never retries POST, 503 without env); `autoTraderApiFor()` routing, `patchSettings` body,
  `expectedUpdated`/`idempotencyKey` passed, flatten `confirm` text.
- Contract: a fake EC2 service (in-process `http.createServer`) implementing §4 and §9;
  `src/lib/tests/auto-trader-ec2-*.test.ts` run the real client against it: 409 conflict refresh flow,
  `ERR_CAP`, `ERR_OUT_OF_SCOPE`, warnings rendering, pending → applied.
- Component: markets modal chips; confirm modal diff; status badge states including warmup and stale.
- Service side (hl-ws): validation table tests, transaction + audit row per write, role grants test (`UPDATE`
  on other columns refused), replay and nonce reuse refused.

## 9. Errors, limits, timeouts

### 9.1 Error body

```json
{ "error": { "code": "ERR_CAP", "message": "maxDeltaUsd 3000 is above the signer order cap 2500.",
             "field": "maxDeltaUsd", "requestId": "r-01HF…" } }
```

The terminal's `json()` reads `data.error` as a string today; the client must accept the object form (or the
service also sends `"error": "<message>"` plus a top-level `"code"`; pick one in §11).

| HTTP | Code | Meaning | UI shows |
|---|---|---|---|
| 400 | `ERR_BAD_REQUEST` | malformed JSON / query | "Request invalid" |
| 400 | `ERR_FIELD` | unknown or read-only field (`agent`, `closeMarkets`, …) | field error |
| 400 | `ERR_VALIDATION` | range/format failure | field error with the rule |
| 400 | `ERR_OUT_OF_SCOPE` | coin not in universe/scope (strict mode or scope op) | chip in red |
| 401 | `ERR_AUTH` | proxy HMAC failed (should only happen on misconfig) | "Service unavailable" |
| 401 | `ERR_SIGNATURE` | bad signature, skew, used or expired nonce | "Signature expired, sign again" |
| 403 | `ERR_NOT_OWNER` | signer ≠ row owner | "Connect the owner wallet 0x…" |
| 403 | `ERR_TIER` | write from preview | "Preview is read-only" |
| 404 | `ERR_NOT_SERVED` | master not on EC2 allow-list | falls back to wxnt path |
| 409 | `ERR_CONFLICT` | `expectedUpdated` mismatch | reload, show what changed, ask again |
| 409 | `ERR_FLATTENING` | state is `flatten-requested` | "Closing in progress" |
| 409 | `ERR_IDEMPOTENCY` | same key, different body | internal bug, ask to retry |
| 409 | `ERR_PAUSED` | op requires active (none in v1; reserved) | — |
| 413 | `ERR_TOO_LARGE` | body > 8 KiB | — |
| 422 | `ERR_CAP` | above a signer cap | cap value + "raised only by the owner on the signer" |
| 429 | `ERR_RATE` | rate limit | retry-after seconds |
| 502/503/504 | `ERR_UNAVAILABLE` / `ERR_TIMEOUT` | service, DB or upstream down | "EC2 service unavailable; nothing was changed" (reads) or "unknown: check status" (writes) |

### 9.2 Timeouts and partial failure

- Browser → function 20 s (same as `api.ts` today); function → EC2 15 s; DB statement 5 s.
- A write is atomic in the DB: either row + audit both commit, or neither.
- If the function times out after sending a POST, the outcome is unknown. The UI does **not** retry; it reads
  `status` once (as `signedCall()` does now) and, if needed, the latest audit entry by `requestId`. Re-sending
  with the same `idempotencyKey` is safe and returns the stored result.
- No fallback to Neon for EC2-served masters on error.

## 10. Migration off Neon (PROPOSED)

| Phase | What | Exit check |
|---|---|---|
| 0 | This document. | Owner decisions in §11. |
| 1 | Reads from EC2 for Smurf and Auto Trader: add Smurf to the status API allow-list (`STATUS_MASTERS`), apply the staged Caddy route (needs a Caddy restart, owner OK), merge wxnt #65, terminal flag `read` for both. | UI shows EC2 state, plan and cycle times; matches `control.js show`. |
| 2 | Build `copybot-35ac-control.service` + role + `cb_api_nonces`, Caddy route, `api/ec2-copybot.js`. Preview tier read-only. Write flag on for one master after an owner-run test (pause/resume while already paused, a no-op settings patch). | Audit rows show `via: x1-terminal`; next cycle applied. |
| 3 | DB-driven scope: `cb_signal_scope` table, engine reads it each cycle (embedded in the signed signal body so plan and signal agree), writes `last_plan.scope` and `settingsRev`; seed from current `ACCOUNT_SCOPE`; first commit the 2026-12-01 Smurf hot-patch to git so git = host. | Restart once (warmup cycle), effective scope equals seed. |
| 4 | UI cutover per master: flag `write`; wxnt refuses writes for EC2-served masters (`409 served by EC2`); daily drift check compares Neon vs EC2 settings/state and alerts on difference. | One week without drift or support issues. |
| 5 | Cleanup: remove the EC2 masters from Neon writes entirely; keep Neon rows read-only; document `control.js` as break-glass. | — |

Rollback, any phase:

- Flag `off` for the master (terminal routes back to wxnt; writes there do not reach EC2, which is the current
  state).
- Remove the `api/ec2-copybot.js` function or its env vars → 503, nothing written.
- `systemctl stop copybot-35ac-control` (engine unaffected).
- `control.js` remains the operator path throughout.
- Restore settings from `cb_audit.before` of the bad change via `control.js set`.
- Scope table: reseed from the git `ACCOUNT_SCOPE`; if the table read fails the engine uses the last good
  scope, then the git constant, never an empty scope.
- Neon rows kept read-only for 30 days after phase 4 (owner to confirm N).

## 11. Open questions, risks, decisions needed

| # | Question | Default proposal |
|---|---|---|
| 1 | CloudFront/Caddy route for the new service (same distribution as ec2-keys and the staged status route?) | Same distribution, new path; Caddy restart needs owner OK (it briefly interrupts `/api/ec2-keys`). |
| 2 | New service vs extending the status service | New unit (§2.3). |
| 3 | Who may sign for sub-accounts | Only the stored `owner`; no delegation in v1. |
| 4 | Flatten from the UI at all? | Yes, with typed confirmation; or keep it operator-only in phase 2. |
| 5 | Do scope changes need a second approval (operator) besides the owner's signature? | Owner signature + typed confirmation; operator notified via audit. |
| 6 | Smurf is not in the status API's `STATUS_MASTERS` allow-list (only Auto Trader). | Add in phase 1. |
| 7 | Signer configs for `moodring` (#274) and `smurf` (#277) are still **draft** PRs in hl-ws although the engine maps both accounts. | Merge or record what is deployed before the API trusts `signer-caps.json`. |
| 8 | The Smurf `ACCOUNT_SCOPE` hot-patch (2026-12-01 ~13:00 HST) is not in git. | Commit it before phase 3. |
| 9 | Does the engine ever write `cb_followers.updated`? If yes, `expectedUpdated` races with cycles. | Verify; else add `settings_rev bigint`. |
| 10 | `COPYBOT_CLOSE_REMOVED_READY` on the EC2 engine: not verified for this doc. | Read the unit env before enabling close-removed in the UI. |
| 11 | `flowPct`, `sizeBy`, `maxDeltaEqPct` (wxnt-only fields) in v1? | Not in v1. |
| 12 | Error body shape (object vs string) | Object, client updated in the same PR. |
| 13 | `getNonce()` expects `serverPubKey`. | Add an EC2 variant that does not require it. |
| 14 | Neon read-only retention N | 30 days. |
| 15 | Risks: two writers (control.js and API) on one row; a master routed to the wrong API | Both lock `FOR UPDATE` and `expectedUpdated` catches lost updates; allow-list in both function and service (`ERR_NOT_SERVED`). |

## Appendix A. The 2026-12-01 Smurf scope change through this API

What happened (~13:00 HST): Smurf's `include` already listed `xyz:SOXL`, `xyz:XYZ100`, `xyz:SKHX`, `xyz:SNDK`, `xyz:AAPL`,
but `ACCOUNT_SCOPE` only had Auto Trader, so the engine computed no target for those five. It was fixed by a
hot-patch to `signal.js` and a restart.

Through the API (no restart, one warmup-free pickup):

1. `GET scope` before returns `"stored": [], "effective": []`, and `GET status` would already flag the gap
   (settings vs universe):

```json
{ "warnings": [ { "code": "WARN_OUT_OF_SCOPE", "coins": ["xyz:SOXL","xyz:XYZ100","xyz:SKHX","xyz:SNDK","xyz:AAPL"] } ] }
```

2. Owner signs `POST scope` (class C confirmation):

```json
{ "add": ["xyz:SOXL","xyz:XYZ100","xyz:SKHX","xyz:SNDK","xyz:AAPL"], "remove": [],
  "expectedUpdated": null, "idempotencyKey": "ui-smurf-scope-20261201" }
```

3. Response: `{ "ok": true, "before": [], "after": [the five coins], "pickup": { "status": "pending" } }`;
   the `cb_audit` row has the same before/after, `act: "scope"`, `via: "x1-terminal"`.

4. Next cycle: `GET scope` shows `effective` equal to `stored`, and the plan has rows with score / target /
   gap for the five coins.

## Appendix B. Glossary

| Term | Meaning |
|---|---|
| master | The trading account a follower row trades (`cb_followers.master`); for Auto Trader a sub-account. |
| owner | The account that signs for the row; equals master for main accounts. |
| agent | The Hyperliquid API wallet pinned on the row; must match the signer mapping. |
| policy signer | AWS Lambda that signs orders within per-account caps (accounts `moodring`, `smurf`); the only signing path here. |
| universe | Legacy coin list every follower can trade (`UNIVERSE` in `signal.js`). |
| scope | Extra coins per master on top of the universe (`ACCOUNT_SCOPE`, PROPOSED `cb_signal_scope`). |
| include / exclude | Follower filters over universe + scope; `include: null` = all; exclude wins. |
| book leverage | `targetLev` if set, else `leverage`; compared to signer `maxGrossLev`. |
| warmup | First cycle after an engine start: stops only. |
| closeMarkets | Server-derived queue of deselected markets to close reduce-only. |
