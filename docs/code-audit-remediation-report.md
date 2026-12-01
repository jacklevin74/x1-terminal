# X1 Terminal Codebase Audit & Remediation Report

- **Audited commit:** `origin/main` @ `58c481f`
- **Date:** 2026-12-01
- **Scope:** Security & anti-sabotage audit, backend/API/scripts review, trading & Auto Trader correctness, `packages/hl-react` WebSocket/SDK reliability, and frontend code quality / AI-slop cleanup.

---

## Executive Summary

1. **Sabotage / Malicious Code Check: CLEAN.**
   - No backdoors, hidden fee skimmers, obfuscated payloads, malicious postinstall/CI scripts, or unauthorized wallet redirects were found.
   - The builder address (`0x95e1642b6c06e06e6ad9412a90e908dcb09f6c1a`) and builder fee (`f: 50` = 0.05%) are consistent across all client, server, and deployment files.
   - Arbitrum native USDC (`0xaf88d065e77c8cC2239327C5EDb3A432268e5831`) and Hyperliquid Bridge2 (`0x2df1c51e09aecf9cacb7bc98cb1742757f163df7`) match official addresses.
   - Cryptographic subsystems (mobile sync PBKDF2-SHA256 310k + AES-256-GCM; EC2 KMS registrar HMAC + EIP-712 + single-use nonce + cross-account IAM isolation) are well-structured.
2. **Code Quality & Correctness: Mixed — Actionable Issues Identified.**
   - Production TypeScript in `apps/terminal/src` is strict (`0` `as any`, `0` `@ts-ignore` in production `src/`), and core unit tests are strong.
   - However, there are **high-priority security hardening gaps**, **real trading/Auto-Trader/WebSocket bugs**, and **accumulated AI-iteration debt** (duplicated Auto Trader UIs, destructive `catch {}` blocks, unlinted single-line JS outside `src/`, React hook bugs, and leftover session artifacts).

---

## How to Work Through This Report (Agent Handoff Guide)

Work in priority order (**P0 → P1 → P2 → P3**). Keep each priority group (or logical subsystem) in small, focused commits with regression tests. Run `pnpm verify` (`pnpm check && pnpm typecheck && pnpm test && pnpm build:all`) plus `pnpm test:analytics` and `pnpm test:api-agent` before opening/updating PRs.

---

## P0 — Security Hardening (High Priority)

### P0.1 Wire `Content-Security-Policy` and `Permissions-Policy` into Production Headers
- **Files:**
  - `apps/terminal/src/config/security-headers.ts:11-60`
  - `vercel.json:7-25`
  - `apps/terminal/vite.config.ts`
- **Problem:** `security-headers.ts` defines and unit-tests `contentSecurityPolicy` and `securityHeaders`, but neither `vercel.json` nor `vite.config.ts` actually serves them. In production, the app has no CSP while storing plaintext private keys in `sessionStorage`/`localStorage`.
- **Fix:**
  1. Add `Content-Security-Policy` and `Permissions-Policy` headers to `vercel.json` (matching `security-headers.ts`, and tighten `script-src` to remove `'unsafe-inline'` if feasible without breaking TradingView/Vite).
  2. Add a test verifying `vercel.json` headers stay in sync with `security-headers.ts` so they cannot drift again.

### P0.2 Reduce Blast Radius of Plaintext X1 Master Derived Key in `sessionStorage`
- **File:** `apps/terminal/src/lib/x1/provider.ts:4-6, 43-64, 98-105, 122-129, 167-182`
- **Problem:** The X1 Solana signature derives a full-control Hyperliquid **owner** private key (capable of withdrawals, unlike trading-only agent keys) and caches it in plaintext `sessionStorage` (`x1-terminal:derived-key:v1`). Additionally, `DERIVATION_MESSAGE = "x1-terminal-hyperliquid-key-v1"` has no origin/domain binding.
- **Fix:**
  1. Keep the derived owner key in-memory only (module-scoped closure) rather than persisting it in `sessionStorage` — prompt re-sign on page reload, or encrypt it with a non-extractable WebCrypto key if reload persistence is strictly required.
  2. Document the static `DERIVATION_MESSAGE` compatibility constraint clearly; do **not** change `DERIVATION_MESSAGE` without a migration plan, since changing it changes derived addresses for existing users.

### P0.3 Harden Jurisdiction Gate & API Enforcement
- **Files:**
  - `apps/terminal/src/components/trade/components/jurisdiction-gate.tsx:16-27`
  - `api/jurisdiction.js:2-13`
- **Problem:** `jurisdiction-gate.tsx` fails open (`.catch(() => setState("allowed"))`) on any timeout, network failure, or adblocker rule blocking `/api/jurisdiction`. `api/jurisdiction.js` also returns `{ country: null, restricted: false }` when `x-vercel-ip-country` is absent, and other serverless APIs (`/api/ec2-keys`, `/api/copybot`, `/api/auto-trader-signal`) do not enforce geo restrictions.
- **Fix:**
  1. Decide explicitly whether failure/timeout should fail closed with a retry UI in production (while allowing localhost/dev override).
  2. In `api/jurisdiction.js`, distinguish production (`VERCEL_ENV === "production"`) from local dev when `x-vercel-ip-country` is missing.
  3. Enforce `x-vercel-ip-country` checks server-side on trading/key-provisioning endpoints if required by compliance.

### P0.4 Fix Rate-Limit Spoofing on `/api/ec2-keys` & Protect `/api/builder-users`
- **Files:**
  - `api/ec2-keys.js:24-28, 57, 60-64, 103, 106`
  - `api/builder-users.js:3-16`
- **Problem:**
  - `api/ec2-keys.js` forwards `x-forwarded-for.split(",")[0]` to EC2, which uses it for per-client rate limiting — callers can spoof the first IP to bypass `clientLimit`.
  - `api/ec2-keys.js:57` does a case-sensitive `content-type !== "application/json"` check *after* reading the body; line 62 uses `host.startsWith("localhost")` (matches `localhost.evil.com`); line 33 counts UTF-16 code units instead of UTF-8 bytes; line 103 allows JSON arrays (`typeof data !== "object"`).
  - `api/builder-users.js` has no auth or rate limiting and swallows all exceptions in `catch {}` without logging.
- **Fix:**
  1. Use Vercel's trusted `x-real-ip` / `x-vercel-forwarded-for` (or rightmost untrusted hop) in `api/ec2-keys.js`.
  2. Normalize `content-type` before reading the body, validate exact localhost hostname (`hostname === "localhost" || hostname === "127.0.0.1"`), measure byte length via `Buffer.byteLength`, reject arrays (`Array.isArray(data)`), and log unexpected 500 errors.
  3. Add caching/rate-limiting (or auth if intended to be private) and structured error logging to `api/builder-users.js`.

### P0.5 Pin Auto Trader Backend Key Fingerprint (Defense-in-Depth)
- **Files:**
  - `vercel.json:31-38`
  - `apps/terminal/src/lib/auto-trader/api.ts:83-100`
- **Problem:** Auto Trader seals trading-only agent keys with `nacl.box` using whatever `serverPubKey` is returned by `https://wxnt-sale-sim.vercel.app/api/copybot`. If that external Vercel deployment is compromised, it can substitute its own public key.
- **Fix:** Pin the expected `serverPubKey` (or an allowlist of key hashes via `VITE_AUTO_TRADER_SERVER_PUBKEYS`) in the frontend and reject mismatches before sealing.

---

## P1 — Trading, Auto Trader & `packages/hl-react` Bugs (High Priority)

### P1.1 Fix Order Amendment Scientific Notation & Reduce-Only Minimum Check
- **File:** `apps/terminal/src/lib/trade/amend-order.ts:76, 83, 92`
- **Problem:**
  - Line 92 passes `amount.toString()` to Hyperliquid `modify`, which emits scientific notation (e.g. `"1e-7"`) in `big.js` for small sizes and gets rejected by Hyperliquid.
  - Line 76 (`if (value.lt(10))`) blocks valid reduce-only amendments under `$10` even though Hyperliquid exempts reduce-only orders from the `$10` minimum notional.
- **Fix:** Use `amount.toFixed()` (stripping trailing zeros cleanly without scientific notation) and exempt `reduceOnly` orders from the `$10` minimum check. Add unit tests in `amend-order.test.ts`.

### P1.2 Fix `accountEquity()` in Auto Trader for `unifiedAccount` and `portfolioMargin`
- **File:** `apps/terminal/src/lib/auto-trader/targets.ts:75-92`
- **Problem:**
  - In `unifiedAccount` mode (lines 86–89), `accountEquity()` computes equity solely from `spot.balances` USDC `total` and ignores `assetPositions[].position.unrealizedPnl` (despite declaring it in the input type).
  - Mode `"portfolioMargin"` returns `null` (line 83), contradicting `apps/terminal/src/lib/trade/account-mode.ts:2`.
- **Fix:** Include `unrealizedPnl` in unified equity calculation and handle `"portfolioMargin"` consistently with `account-mode.ts`. Add unit tests covering all three account modes.

### P1.3 Harden Emergency Close-All (`close-now.ts`)
- **File:** `apps/terminal/src/lib/auto-trader/close-now.ts:44-74`
- **Problem:**
  - Missing a midpoint in `allMids` for one position throws and aborts closing **all** positions.
  - Sequential submission aborts on the first failure, leaving remaining positions open.
  - Hardcoded `slippageBps: 100` (1%) IOC can underfill on thin HIP-3 markets.
  - Immediately polls `clearinghouseState` with zero settlement delay, risking false errors when closes succeeded.
- **Fix:** Attempt to close every position independently (collecting per-position errors rather than aborting on first failure), allow configurable/higher emergency slippage or fallback retry, and poll `clearinghouseState` with short backoff/retry before reporting remaining open positions.

### P1.4 Fix Cross-DEX Symbol Collisions & Client Clock Skew in Auto Trader
- **Files:**
  - `apps/terminal/src/lib/auto-trader/phase.ts:45-47`
  - `apps/terminal/src/lib/auto-trader/targets.ts:70-71`
  - `apps/terminal/src/lib/auto-trader/forecast.ts:34-35`
  - `apps/terminal/src/lib/auto-trader/api.ts:147, 197`
- **Problem:**
  - `sameMarket` strips DEX prefixes (`a.split(":").at(-1) === b.split(":").at(-1)`), conflating e.g. `BTC` and `xyz:BTC`.
  - `completedClose` compares server `current.lastCycle` against client `Date.now()`, which fails if the user's system clock is ahead of the server.
- **Fix:** Compare canonical DEX-qualified symbols (preserving DEX prefix when present) and compare `current.lastCycle` against the previously observed server `lastCycle` (or server timestamp) instead of local `Date.now()`.

### P1.5 Fix Math & Precision Bugs (`numbers.ts`, `tpsl.ts`, `orderbook.ts`)
- **Files:**
  - `apps/terminal/src/lib/trade/numbers.ts:65-77, 87-94`
  - `apps/terminal/src/lib/trade/tpsl.ts:4-32`
  - `apps/terminal/src/lib/trade/orderbook.ts:54-63`
- **Problem:**
  - `floor()` uses `Big.roundDown` (truncation toward zero), which is wrong for negative numbers (`-1.29` → `-1.2` instead of `-1.3`).
  - `floorToString()` round-trips `Big -> number -> Big`, introducing IEEE-754 precision loss.
  - `limitDecimalInput()` leaves a trailing `"."` when `maxDecimals === 0`.
  - `calculateTpPrice` / `calculateSlPrice` can return `"0.00"` or negative strings when `pct >= 100`.
  - `aggregateLevels()` uses `Math.floor(p / tickSize) * tickSize` / `Math.ceil`, causing IEEE-754 bucketing drift and duplicate float map keys.
- **Fix:** Fix each utility with `Big` arithmetic (or integer tick math for `aggregateLevels`), clamp/reject non-positive TP/SL outputs, strip trailing decimal point when `maxDecimals === 0`, and add regression tests for each case.

### P1.6 Fix `packages/hl-react` Network Switch, Subscription Leaks & Cache Bug
- **Files:**
  - `packages/hl-react/src/provider.tsx:78-100`
  - `packages/hl-react/src/hooks/utils/useSub.ts:58-75, 95`
  - `packages/hl-react/src/store.ts:209-217, 246-247, 356-369, 450-497`
  - `packages/hl-react/src/clients.ts:18, 30, 95-100`
  - `packages/hl-react/src/internal/websocket/live-orderbook.ts:103, 106-111, 169-174`
  - `packages/hl-react/src/signing/l1-agent-wallet.ts:25-27, 44`
- **Problems & Fixes:**
  1. `provider.tsx`: Re-initialize or reset the Zustand store when `env` (`Mainnet` ↔ `Testnet`) changes, and move `setDebugStore`/`registerChaosHarness` out of render into `useEffect`.
  2. `useSub.ts` & `batch-updater.ts:87-90`: Guard `batchUpdater.add()` after `destroy()`, don't bind a shared subscription to only the first consumer's updater, and make manual `unsubscribe()` idempotent so unmount doesn't double-decrement `refCount`.
  3. `store.ts`: Clean up error entries when `maxTrackedKeys` is hit; prevent double `subscription.unsubscribe()` when `releaseSubscription` runs while `runtime.promise` is pending; don't let a second consumer bypass reconnect backoff/cooldown.
  4. `clients.ts`: Store `ExchangeClient` in `tradingClientCache` (`LRU(4)`) instead of the unbounded `cache` Map.
  5. `live-orderbook.ts`: Schedule a retry timer when `shortened` skips a flush; compute `spread` with `Big` (or decimal math) from consistent book levels; attach `.catch()` to late `sub.unsubscribe()` cleanup.
  6. `l1-agent-wallet.ts`: Validate `domain.version === "1"` and `verifyingContract` in `isL1AgentDomain`, and don't silently coerce unknown `source` values to `"b"` (Testnet).

### P1.7 Fix Dev Demo-Sim State Machine (`hooks.ts` & `demo-sim.ts`)
- **Files:**
  - `apps/terminal/src/lib/auto-trader/hooks.ts:55-58`
  - `apps/terminal/src/lib/auto-trader/demo-sim.ts:94-134`
- **Problem:** In dev mode, `register` passes a function body, so `demoAction` stores `status.settings = undefined`, causing `resume` to silently no-op; `flatten` is also unhandled. (Confirmed gated to `import.meta.env.DEV`, no prod leakage.)
- **Fix:** Resolve the body before passing to `demoAction` and implement the `"flatten"` branch in `demo-sim.ts`.

---

## P2 — Server, Analytics & Script Reliability (Medium Priority)

### P2.1 Eliminate Destructive `catch {}` Blocks & Non-Atomic Writes
- **Files:**
  - `server/analytics/collect.js:38-45`
  - `server/analytics/remote.js:49, 55, 65`
  - `server/analytics/report.js:50`
  - `scripts/configure-analytics-remote.js:9-12`
  - `scripts/prepare-analytics-snapshot.js:1, 12-13`
  - `scripts/serve-analytics.js:4`
- **Problem:**
  - `collect.js:45` and `configure-analytics-remote.js:9` catch *all* errors (not just `ENOENT`), risking silently wiping `collection.json` or `.env`.
  - `atomicJson` in `collect.js:38` uses `${path}.${process.pid}.tmp` (collides on concurrent writes; leaks `.tmp` on rename failure).
  - `prepare-analytics-snapshot.js` deletes `published/` before `rename(stage, output)`.
  - `remote.js:55` misreports snapshot validation errors as Neon outages and iterates `response.body` without null-checking.
  - `serve-analytics.js:4` writes a 500 without checking `res.headersSent` or logging.
- **Fix:** Check `err.code === "ENOENT"` explicitly, add random suffixes + `finally` cleanup to temp files, swap directories safely, separate validation errors from transport errors, and log unexpected exceptions.

### P2.2 Expand Biome Linting & Formatting Beyond `**/src/**/*`
- **File:** `biome.json:10-23, 39, 43`
- **Problem:** `api/`, `server/`, and `scripts/` are excluded from Biome, resulting in unreadable minified single-line JS files. Also `useExhaustiveDependencies` and `noExplicitAny` are only `"warn"`.
- **Fix:** Include `api/**`, `server/**`, and `scripts/**` in Biome, run `biome check --write` on them, and evaluate promoting `noExplicitAny` and `useExhaustiveDependencies` to `"error"` in production `src/`.

---

## P3 — Frontend Architecture & AI-Slop Cleanup (Medium / Low Priority)

### P3.1 Consolidate Duplicated Auto Trader & Key Export Implementations
- **Files:**
  - `apps/terminal/src/components/auto-trader/auto-trader-panel.tsx` (841 LOC) vs `apps/terminal/src/components/trade/auto/auto-trade-panel.tsx` + `hooks/use-auto-trader.ts` + `hooks/use-auto-trader-setup.ts`
  - `apps/terminal/src/components/api-wallets/api-key-export.tsx` vs `apps/terminal/src/components/trade/components/export-key-modal.tsx`
- **Fix:**
  1. Refactor `auto-trader-panel.tsx` to share `useAutoTrader` / `useAutoTraderSetup` (reconciling the `removedMarketsForSave` divergence at line 160).
  2. Extract a single shared key-export modal component.
  3. Consolidate the 4 duplicate 1Hz `setInterval` clocks into one shared `useNow` hook and consolidate the 3 `eip6963:announceProvider` listeners.

### P3.2 Fix React Hook & Re-Render Bugs
- **Files:**
  - `apps/terminal/src/components/trade/tradebox/order-toast.tsx:13-28, 180` — stabilize `onRemove` via ref or `useCallback` so toast timers don't reset on every parent render.
  - `apps/terminal/src/components/trade/auto/auto-trade-panel.tsx:62, 113` — push `useNow(true)` down into only the countdown leaf component and remove `key={JSON.stringify(settings)}`.
  - `apps/terminal/src/hooks/use-auto-trader-setup.ts:49-79` & `apps/terminal/src/hooks/use-auto-trader.ts:69` — replace React state double-click guards with a `useRef` lock, reset `pending` generated key when `master`/`owner` changes, and keep `demoFeeApproved` in sync with `master`.
  - `apps/terminal/src/components/trade/positions/use-withdrawal-recipient.ts:44, 103-105` — remove unused `account` dep hack and avoid continuous 2s wallet polling when not needed.

### P3.3 Clean Up Repo Clutter, Leftover Routes & Upstream Branding
- **Files:**
  - `BUILD-REPORT.md:47` — remove or archive (53 KB AI session log leaking local path `/Users/yakovlevin/dev/backpack/...`).
  - `apps/terminal/src/routes/newtheme.tsx` & `apps/terminal/src/components/newtheme/newtheme-page.tsx:41` — remove leftover PR #2 design preview route from production bundle.
  - `scripts/inspect-btc-position.js` — remove one-off debug script with hardcoded personal address.
  - `apps/terminal/src/config/app.ts:36, 39` — update residual `GITHUB_URL` (`vipineth/hypeterminal`) and `LIFI_INTEGRATOR` (`"hypeterminal"`) if X1 Terminal should use its own values.
  - `research/` (3.9 MB) & `pipeline/` (68 KB) — consider moving out of the app repo to keep clones and context lean.
