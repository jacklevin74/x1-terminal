# EC2 KMS keys for `/api_keys`

`/api_keys` lets a connected owner wallet create and manage non-exportable
`ECC_SECG_P256K1` / `SIGN_VERIFY` AWS KMS keys through a service on EC2 (`us-east-2`).
The service never signs, approves on Hyperliquid or trades (`capabilities.sign` is always `false`).
Hyperliquid approval stays in the browser, through `approveAgent` signed by the owner. With
`X1_REGISTRATION_FUNCTION_ARN` set (`capabilities.register: true`) it also relays the owner's signed
registration to the signer account; see [Signer account](#signer-account-698936856402).

## Architecture

```
Browser (/api_keys) ── same-origin /api/ec2-keys?op=…&owner=… ──▶ Vercel function api/ec2-keys.js
  (no AWS access; HMAC-signs each request) ── HTTPS ──▶ CloudFront <id>.cloudfront.net (caching disabled)
  ── HTTP :80 + X-Origin-Verify ──▶ Caddy on EC2 (port 80 open only to the CloudFront origin-facing prefix list)
  ──▶ x1-ec2-keys on 127.0.0.1:8790 ──▶ AWS KMS (assumed registrar or lifecycle role, temporary credentials)
```

- CloudFront: viewer HTTPS only (default `*.cloudfront.net` certificate), PriceClass_100,
  managed `CachingDisabled` cache policy, origin request policy `x1-ec2-keys-origin` that forwards
  all query strings and only `content-type`, `x-auth`, `x-proxy-ts`, `x-proxy-auth`, `origin`.
  It adds the custom origin header `X-Origin-Verify: v1:<secret>`; Caddy answers 403 without it and
  strips it before proxying. The secret lives in `/etc/caddy/origin-verify.env` (0600); Caddy runs
  without `--environ` and with its admin API off so the value never reaches logs or a local endpoint.
- Origin hop CloudFront → EC2 is plain HTTP. Its contents are protected by the proxy HMAC (replay-checked)
  and owner signatures (single-use nonces); the origin-verify value is visible on that hop, which is why
  the security group still admits only CloudFront.
- `X-Forwarded-For` arrives as `browser, vercel-egress, cloudfront-edge`. With `X1_TRUSTED_HOPS=1` the
  service keys unauthenticated limits on `vercel-egress` (what CloudFront saw) and, after the HMAC
  verifies, per-client limits on `browser` (set by the Vercel proxy).
- Optional: AWS WAF on the distribution (rate-based rule, ~$5/month + $1/rule + per-request) is not needed
  for this traffic level because unauthenticated requests stop at Caddy or the HMAC check.
- Later custom domain: request an ACM certificate in **us-east-1** for e.g. `keys-api.<domain>`, add it
  as an Alternate domain (CNAME) on the distribution with `sni-only`, create a CNAME/alias record to the
  `*.cloudfront.net` name, then change `EC2_KEYS_URL`. Nothing changes on EC2.

No SSH tunnel is in the request path. Local `vite dev` proxies `/api/ec2-keys` to the
deployed Vercel function (`EC2_KEYS_DEV_TARGET` overrides the target); the function
refuses a cross-origin POST, so local dev can read status but not change keys.

### Proxy authentication

`X-Proxy-Auth = hex(HMAC-SHA256(secret, method + "\n" + pathAndQuery + "\n" + ts + "\n" + hex(sha256(body))))`,
with `X-Proxy-Ts = ts` (ms). The service checks it with a constant-time compare, allows
±60 s of skew, and refuses a repeated `(ts, mac)` for 120 s. Anything else gets 401,
including `/health`.

There are two secrets. Vercel **Production** holds `proxy.secret`, Vercel **Preview** holds
`proxy-preview.secret`. The secret that verifies decides the tier:

| Tier | Accepted `Origin` | Operations |
|---|---|---|
| production | `https://x1-terminal-20261029.vercel.app` (+ `X1_EXTRA_ORIGINS`) | all |
| preview | `https://x1-terminal-20261029-*-jacklevin74s-projects.vercel.app` | `status` only, unless `X1_PREVIEW_MUTATIONS=1` |

`http://localhost:4173` is accepted only when `NODE_ENV` is not `production`.
Rate limits: 30 requests/min per client, 120 failed-auth requests/min per peer,
5 creates/hour and 30 changes/hour per owner, plus the 3-active-keys-per-owner quota.

### Operations

| op | Method | Effect |
|---|---|---|
| `status` | GET | Public metadata. Key ARN, trading account and limits only with a session in `X-Auth`. States: `awaiting_approval`, `disabled`, `pending_deletion` (+`deletionDate`). The page shows "Authorized on Hyperliquid" from Hyperliquid's own `extraAgents`. |
| `nonce` | GET | Single-use, 5-minute nonce. |
| `session` | POST | `{owner}`. One owner signature opens a 15-minute read session for the private `status` fields. It authorizes no change. |
| `create` | POST | `{owner,name,days}`. Idempotent: the same owner, nonce and body returns the original result; an uncertain `CreateKey` is never retried. A definite AWS refusal (e.g. validation) frees the owner to try again. |
| `rename` | POST | `{id,name,owner}`. Display name only. |
| `disable` / `enable` | POST | `{id,owner}` → `DisableKey` / `EnableKey`. `disable` and `delete` answer 409 while the signer record is or may be enabled. |
| `delete` | POST | `{id,owner[,days]}` → `ScheduleKeyDeletion` (default 30, 7–30). The page tells the owner to also remove the Hyperliquid API wallet. |
| `cancel-delete` | POST | `{id,owner}` → `CancelKeyDeletion`. KMS leaves the key disabled. |
| `registration` | POST | `{message,signature}` → `lambda:InvokeFunction` on `hl-api-keys-registrar`. Carries its own `X1ApiKeysRegistration/1` signature instead of `X-Auth`. 405 when not configured. |

Every other POST carries the `X1Ec2KeyCreation/1` EIP-712 envelope with `action` = op name,
`target` = owner, the nonce, a timestamp (±120 s) and `keccak256(body)`; the signer must
equal the record's owner. Each create and change is appended to
`/var/lib/x1-ec2-keys/audit.jsonl` (`ts, owner, op, id, agent, result`). No credentials or signatures
appear in responses or logs, and no ARNs in logs. The one ARN in a response is `kmsKeyArn` of a registrable key,
because the owner signs it, and only the owner gets it.

Sessions (`src/sessions.js`) are kept in memory as SHA-256 hashes, so a restart ends them and the page asks for a new
signature. The token travels in `X-Auth`, the only header for this that the CloudFront origin request policy already
forwards. Like all contents it is readable on the plain HTTP hop from CloudFront to EC2, for its 15 minutes.

## Signer account (698936856402)

Keys can be created in the signer account, where `hl-api-keys-signer` may sign with them. Its Lambdas, tables and roles
belong to `x1-labs/hl-ws` (`signer/infra/api-keys-signer.yaml`); its contract is `signer/API_KEYS_SIGNER.md` there.

### Settings (`/etc/x1-ec2-keys/env`)

| Variable | Meaning | Unset |
|---|---|---|
| `X1_REGISTRAR_ROLE_ARN`, `X1_LIFECYCLE_ROLE_ARN` | Roles to assume. Their account is where keys are created | Service does not start (as before) |
| `X1_SIGNER_ROLE_ARN` | `role/hl-api-keys-signer` in the same account. Adds `SignerMaySign` and `OnlyTheSignerMaySign` to the key policy | Key policy as before: nobody is granted `kms:Sign`. In 698936856402 the service refuses to start |
| `X1_LEGACY_LIFECYCLE_ROLE_ARN` | Lifecycle role of the previous account. A key is managed by the role in its own account | Disable, enable and delete of keys in another account answer 403 |
| `X1_REGISTRATION_FUNCTION_ARN` | `hl-api-keys-registrar` in 698936856402, invoked with the registrar role | No registration: `capabilities.register` is `false` and the page does not offer it |

There is no built-in default account: a deployment that changes nothing keeps creating keys in 938952892987 with the
same key policy.

### Registration and ordering

1. Create the key, then authorize its address on Hyperliquid.
2. **Register with signer**: the owner signs the trading account and limits. The record starts disabled.
3. **Enable signing**: a second signature.

The browser creates the nonce and timestamp and the owner signs them with every other field. This service checks the
signature, ownership, key and freshness (±5 min) only to refuse bad requests early, then forwards `{message, signature}`
once, without a retry. The Lambda verifies everything again and enforces the single-use nonce, so a compromised EC2 can
withhold a request but not alter one. EC2 has no DynamoDB access.

A key signs only if both its KMS key and its controller record are enabled. The record is always the one that is disabled
first and enabled last:

- *Disable* and *delete*: **the signer record first, then KMS**, each with its own owner signature. The service refuses the
  KMS step with 409 while the record is enabled or an enable or disable is unconfirmed.
- *Enable*: KMS first, then the record. The record, which EC2 cannot change without the owner, is the last gate.

An abandoned second signature therefore always leaves the record disabled. The signer caches a record for up to 20 s, so
after the first step of a disable the key may still sign for that long, until KMS is disabled too.

| Left unfinished | State | The page offers |
|---|---|---|
| *Disable* or *delete*, first signature | Nothing changed | **Disable** or **Delete** again |
| *Disable* or *delete*, second signature | Record disabled, KMS enabled: cannot sign | **Finish disabling** or **Finish deleting**, one signature. After a reload, **Disable** or **Delete** does the same |
| *Enable*, second signature | KMS enabled, record disabled: cannot sign | **Enable signing** |
| Disabled before this order was introduced | KMS disabled, record still enabled: enabling KMS alone would let it sign | A warning and **Finish disabling**, which disables the record |

`cancel-delete` leaves both disabled.

**Until the signer confirms the disable, the page cannot disable or delete the KMS key of an enabled record: this service
answers 409.** This applies when the registrar is unavailable, and also whenever the signer refuses the disable or does not
confirm it (timeout, `registrar error`). The one exception is the refusal `no such account for this owner`: no record is left
to disable, so the KMS step is allowed. The block also applies if `X1_REGISTRATION_FUNCTION_ARN` is removed while records are
enabled.

The owner's stop that does not depend on EC2 or the registrar is to revoke the API wallet on Hyperliquid (same page). An
administrator can also run `aws kms disable-key`.

This service stores the last state it confirmed (`registration` column). An intent to enable is stored before the Lambda is
called. If an outcome is unknown (timeout, `registrar error`) it is marked `unconfirmed` and the owner signs again. An
unconfirmed `register` can only be repeated with the same account and limits, because the first one may have been applied. If
the Lambda then answers `accountId already registered`, the record stays `unconfirmed` until it accepts an enable, disable or
update, or a read returns it.

**Refresh signer** sends the owner-signed `read` action (`src/signer-record.js`) and replaces the stored state with the live
record. Until then, changes an administrator makes to the table directly are not visible here, so an administrator who enables
a record by hand should ask the owner to refresh. The Lambda must be deployed with `read`; an older one answers
`unknown action`, and nothing changes.

### Cutover (not executed; each step needs the owner's go)

1. Deploy the hl-ws stack in 698936856402 with `EnableRegistrationCaller=false`.
2. Merge and deploy this page to Vercel **before** changing EC2: an older page rejects `capabilities.register: true`, disables
   KMS first (now refused) and cannot open a session. This page also works with the older EC2 service.
3. In 938952892987, replace the inline policy `assume-x1-ec2-key-registrar` of `copybot-kms-shadow-signer` with
   `deploy/instance-assume-policy.signer-account.json`. It must keep the old lifecycle role.
4. On EC2, back up `/etc/x1-ec2-keys/env`, write `deploy/signer-account.env.example` there, install the new code with
   `npm ci` (new dependency: `@aws-sdk/client-lambda`), and run `scripts/check-identity.mjs` with those variables: three
   `pass` lines. `gates/3-ec2-cutover.sh` keeps an existing env file and runs this check.
5. Restart `x1-ec2-keys`. Startup verifies all assumed roles. Until step 6, registration requests answer 503 and change
   nothing.
6. Once the page and EC2 have moved, update the hl-ws stack with `EnableRegistrationCaller=true`.

Rollback: restore the env file and restart. Keys created in 698936856402 stay there. To keep managing them from
the page after a rollback, point `X1_LEGACY_LIFECYCLE_ROLE_ARN` at the lifecycle role in 698936856402.

Existing keys in 938952892987 cannot move or be registered. They stay listed and manageable, and count toward the quota
of 3 until deleted. To replace one: create and register a new key, authorize it, then remove the old API wallet.

## AWS permissions (templates in `deploy/`, `ACCOUNT_ID` filled in by the gate scripts)

- **Instance role** `copybot-kms-shadow-signer`: unchanged. It may assume the two roles below; for the signer account use `instance-assume-policy.signer-account.json`.
  The registrar and lifecycle policies in this directory are for 938952892987. Those for 698936856402 are in the hl-ws stack.
- **`x1-ec2-key-registrar`** (`registrar-policy.json`): `CreateKey` only for tagged,
  single-Region secp256k1 `SIGN_VERIFY` keys with `env=prod`; `TagResource` only with those tags;
  `GetPublicKey`/`DescribeKey` only on its tagged keys. Explicit Deny on Sign, Decrypt, grants,
  `PutKeyPolicy`, untagging, aliases and all lifecycle actions. The key policy is set by
  `CreateKey` itself (`src/kms.js` → `keyPolicy`).
- **`x1-ec2-key-lifecycle`** (`lifecycle-policy.json`): its IAM policy contains **no Allow**.
  The only grant is in each key's own key policy, written at creation:
  Disable/Enable/CancelKeyDeletion/DescribeKey and ScheduleKeyDeletion with a 7–30 day window.
  IAM additionally denies every other action, any key without `app=x1-terminal` and
  `purpose=ec2-api-key`, and any Region but us-east-2. Because no IAM Allow exists, adding
  tags to some other key (for example the copy trader's) grants this role nothing.
- The previous registrar policy is kept in `registrar-policy.previous.json` for rollback.

## Deploy / rollout

Gate scripts in `deploy/gates/`, each run by a person, in order (each has a verify step and a rollback):
`1-iam.sh` → `2-security-group.sh` (dedicated group `x1-ec2-keys-cloudfront`, TCP 80 from
`com.amazonaws.global.cloudfront.origin-facing` only; a separate group because that prefix list counts as
~55 of the 60 inbound rules) → on EC2 `3-ec2-cutover.sh` → `4-cloudfront.sh` → `5-vercel-env.sh` →
on EC2 `6-preview-mutations.sh on|off` around the one real test.

## Rollback

Fastest: `npx vercel env rm EC2_KEYS_URL production` (page shows "EC2 key service unavailable"; keys already
approved on Hyperliquid keep working), or `sudo systemctl stop caddy` on EC2. Full, in reverse order:
`4-cloudfront.sh rollback`, `3-ec2-cutover.sh rollback` (restores the previous code/unit, stops Caddy),
`2-security-group.sh rollback`, and for IAM re-apply `deploy/registrar-policy.previous.json` (fill in
`ACCOUNT_ID`) and delete `x1-ec2-key-lifecycle` (`delete-role-policy`, then `delete-role`).

## Rotate the proxy secret

On EC2: `openssl rand -hex 32 | sudo tee /etc/x1-ec2-keys/proxy.secret >/dev/null` (same for
`proxy-preview.secret`), then from the Mac `vercel env rm EC2_KEYS_PROXY_SECRET production`
and re-run the matching line of `5-vercel-env.sh`; restart `x1-ec2-keys` and redeploy.
Requests fail with 401 between the two steps; nothing else is affected.
The origin-verify secret: write a new `/etc/caddy/origin-verify.env`, update the distribution's
`X-Origin-Verify` custom header to `v1:<new>` (get/update-distribution-config), wait for deploy, then
`systemctl restart caddy`; requests get 403 in between.

## Revoke a key

1. On `/api_keys`, **Remove** the API wallet (revokes Hyperliquid access; owner-signed).
2. **Disable** (reversible) or **Delete** (schedules KMS deletion, 30 days, cancellable) the KMS key.
3. Emergency, without the page: an AWS admin can run `aws kms disable-key --key-id <id>` in us-east-2.

## Tests

```sh
npm ci --prefix tools/ec2-key-registrar --ignore-scripts
npm test --prefix tools/ec2-key-registrar
```

Offline only: fake KMS adapter and throwaway keys. They cover the proxy HMAC
(missing/bad/stale/replayed), method and op checks, body caps, origin tiers, rate limits,
owner signatures, nonces, idempotent create, ownership (403), AWS refusals, audit records,
the startup identity check, database migration, the signer-account key policy and target, and the registration relay
(including sessions, the disable order, `read`, and the EIP-712 test vectors from `API_KEYS_SIGNER.md`).
