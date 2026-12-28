# /api/ec2-keys API reference

The [API Keys page](api-keys.md) uses this endpoint to list, create and manage AWS KMS agent keys. The Vercel proxy forwards requests to the EC2 registrar in us-east-2. The registrar calls KMS. No Lambda is involved in creating or managing keys. Registration with the signer is relayed to the `hl-api-keys-registrar` Lambda in the signer account.

Creating a key can incur charges. Without an owner signature the API returns public metadata only. It cannot export private keys, sign trading actions or authorize an agent on Hyperliquid. The owner approves the public agent address separately through Hyperliquid.

## Read status

This read-only example uses a placeholder wallet. Replace it with the connected owner's public address.

```sh
curl --fail-with-body --silent --show-error \
  'https://x1-terminal-20261029.vercel.app/api/ec2-keys?op=status&owner=0x0000000000000000000000000000000000000001'
```

Example HTTP 200 response with an illustrative agent record

```json
{
  "version": 1,
  "supported": true,
  "region": "us-east-2",
  "owner": "0x0000000000000000000000000000000000000001",
  "canCreate": true,
  "pending": 0,
  "capabilities": { "create": true, "manage": true, "sign": false, "register": false },
  "agents": [
    {
      "id": "e68390f5-38c2-4ce3-9771-6cb352bba042",
      "name": "Desk 1",
      "agent": "0x0000000000000000000000000000000000000002",
      "createdAt": 1800000000000,
      "validUntil": 1802592000000,
      "state": "awaiting_approval"
    }
  ]
}
```

- Use the opaque `id` for management operations. Use the public `agent` address for Hyperliquid.
- `canCreate` reflects quotas and unresolved creation attempts. Rate limits still apply. `pending` counts unresolved records without a public address.
- The registrar reports `awaiting_approval` for an enabled key, `disabled` for a disabled key and `pending_deletion` for scheduled deletion. Check Hyperliquid's `extraAgents` for actual trading approval.
- `capabilities.register` is `true` when registration is configured. Keys created in the signer account then also carry `registration`: `null` before the first request, otherwise `{registered, enabled, unconfirmed}`. The remaining fields need a [read session](#read-the-private-fields). See [Register with the signer](#register-with-the-signer).
- Timestamps are Unix milliseconds. `validUntil` is the requested agent expiry. It does not delete the KMS key. A scheduled deletion may include `deletionDate`.

## Read the private fields

Anyone who knows an owner address can call status, so it leaves out these fields of each registrable key:

- `kmsKeyArn`
- in `registration`: `vault`, `mainAccount`, `maxGrossLev`, `maxOrderUsd`, `maxLeverageSetting`, `maxOrdersPerMin`, `dexes`, `signedAt` and `problem`

To read them, the owner opens a session with one signature:

1. Send `op=session` with body `{"owner":"0x…"}`, authorized like any [mutation](#authorize-a-mutation) with `action` set to `session`.
2. The response is the full status plus `"session":{"token":"<64 hex characters>","expiresAt":<ms>}`.
3. Send `X-Auth: {"session":"<token>"}` with `op=status` until `expiresAt`, 15 minutes later. Polling needs no further signature.

A missing, expired or unknown token, or one of another owner, is not an error: the response is the public status. Only a session of the same owner adds the private fields. A session authorizes no change. The service keeps a hash of the token in memory, so a restart ends all sessions. Keep the token out of storage, URLs and logs; the page holds it in memory only. Responses to owner-signed POSTs contain the private fields without a session. An owner can open 30 sessions or reads per hour. Previews cannot open one.

## Request contract

Use `/api/ec2-keys?op=<operation>&owner=<address>` for every request. Supply only those two query parameters. Use a lowercase 0x-prefixed, 40-hex-digit Ethereum address. Browser requests must be same-origin. Preview deployments normally allow only status reads.

| Method | op | Exact JSON body fields | Result |
| --- | --- | --- | --- |
| GET | status | None | Current owner status. Private fields only with a session in `X-Auth` |
| GET | nonce | None | Single-use nonce and EIP-712 schema |
| POST | session | owner | Full status and a 15-minute read session |
| POST | create | owner, name, days | Create or retrieve the matching key |
| POST | rename | owner, id, name | Change the registrar label |
| POST | disable | owner, id | Disable an enabled key. 409 while the signer record is or may be enabled |
| POST | enable | owner, id | Enable a disabled key |
| POST | delete | owner, id, optional days | Schedule deletion in 7–30 days, default 30. 409 as for disable |
| POST | cancel-delete | owner, id | Cancel scheduled deletion and leave the key disabled |
| POST | registration | message, signature | Register, update, enable, disable or read the key at the signer |

POST requests require `Content-Type: application/json` and a body of at most 4,096 bytes. All except registration require an `X-Auth` header. The body owner must match the query owner. Extra body fields are rejected. Names allow 1–16 ASCII letters, digits, spaces, underscores or hyphens, without leading or trailing spaces. For create, days must be the number 7, 30 or 90.

Successful POSTs return HTTP 200 and the updated status object. Create adds `createdAgentId`. Other mutations add `updatedAgentId`. Match the returned ID to an entry in `agents`. Deleting or disabling a key does not revoke its Hyperliquid approval.

## Authorize a mutation

1. Fetch `op=nonce` for the same owner. The nonce is 32 lowercase hexadecimal characters and expires after five minutes. Validate the returned domain and types against the expected schema below before requesting a signature.
2. Serialize the body once as UTF-8 JSON. Compute `bodyHash` as Keccak-256 of those exact bytes. Use the same serialized string as the HTTP body.
3. Have the connected owner sign EIP-712 typed data with primary type `Request`. Set `action` to the exact operation, `target` to the owner address, `nonce` to the returned string and `timestamp` to the current Unix time in milliseconds. The registrar accepts up to 120 seconds of clock skew.
4. Check the connected owner again. Send `X-Auth` as a JSON string containing `nonce`, numeric `timestamp` and the wallet's hex `signature`. Keep the signature out of logs. The proxy supplies its own upstream authentication.

Example nonce response showing the required field order

```json
{
  "nonce": "0123456789abcdef0123456789abcdef",
  "domain": { "name": "X1Ec2KeyCreation", "version": "1" },
  "types": {
    "Request": [
      { "name": "action", "type": "string" },
      { "name": "target", "type": "address" },
      { "name": "nonce", "type": "string" },
      { "name": "timestamp", "type": "uint64" },
      { "name": "bodyHash", "type": "bytes32" }
    ]
  }
}
```

Example create body

```json
{"owner":"0x0000000000000000000000000000000000000001","name":"Desk 1","days":30}
```

The [TypeScript client](../apps/terminal/src/lib/ec2-keys/api.ts) implements signing, response validation and owner checks.

## Register with the signer

`op=registration` relays an owner-signed message to `hl-api-keys-registrar` in account 698936856402. It needs no `X-Auth` and no `op=nonce`: the signature covers every field and the Lambda verifies it. The contract is "Owner-signed registration" in `x1-labs/hl-ws` `signer/API_KEYS_SIGNER.md`; the [client module](../apps/terminal/src/lib/ec2-keys/registration.ts) implements it.

- Domain: `{"name":"X1ApiKeysRegistration","version":"1","chainId":42161}`. The wallet must be on Arbitrum One to sign. Nothing is sent on chain.
- Primary type: `ApiKeyRegistration(string action,address owner,string accountId,string kmsKeyArn,address agent,address vault,address mainAccount,string maxGrossLev,string maxOrderUsd,string maxLeverageSetting,string maxOrdersPerMin,string[] dexes,string nonce,uint64 timestamp)`
- Body: exactly `{"message":{…all 14 fields…},"signature":"0x…"}`, with `timestamp` as a JSON number.

| Field | Value |
| --- | --- |
| action | `register` (creates the record, disabled), `update` (replaces all limits), `enable`, `disable` or `read` |
| accountId, kmsKeyArn, agent | The key's `id`, `kmsKeyArn` and `agent` from status with a session |
| vault, mainAccount | Exactly one is non-zero: a subaccount, or the owner itself. Fixed after `register` |
| maxGrossLev, maxOrderUsd, maxLeverageSetting, maxOrdersPerMin | Plain decimals. `""` means the ceiling: 5, 2500, 5, 120. Always `""` for enable and disable |
| dexes | Subset of `""` (main) and `"xyz"`. `[]` means both. Always `[]` for enable and disable |
| nonce, timestamp | 32 random lowercase hex characters, single use, and the current time in milliseconds, ±5 minutes. Both are generated by the client |

Success returns the status object with `updatedAgentId`. The key's `registration` holds `registered`, `enabled`, `vault`, `mainAccount`, the limits and `unconfirmed`, a list of `register`, `limits` or `enabled` for changes whose outcome is unknown. It is the last state this service confirmed. Use `read` to refresh it.

Authorize the agent on Hyperliquid before registering. Register and enable require an enabled KMS key.

**To stop a key, disable the signer record first and the KMS key second:** send the registration `disable`, wait for its success, then send the KMS `disable` or `delete`. The service enforces this. While the record is enabled, or an enable or disable is `unconfirmed`, the KMS operation answers 409 and changes nothing. If the second signature is abandoned, the signer record is already disabled and the key cannot sign once the signer's cached record expires, within 20 seconds.

**To start a key, enable KMS first and the signer record second.** The key signs only after the second step.

In both orders an abandoned second signature leaves the signer record disabled.

### Read the live record

`action: "read"` returns the signer's current record, including changes an administrator made directly. It uses the same domain, type and `op=registration` request. Set `owner`, `accountId`, `nonce` and `timestamp` as usual. Leave every other field empty: zero addresses, `""` and `[]`. No session or KMS key ARN is needed, and the KMS key may be in any state.

The service replaces its stored `registration` with the answer, clears `unconfirmed` and returns the full status. Each read needs a wallet signature, so do not poll it.

- `enabled`, the trading account and the limits are the live values. A limit above the ceiling is shown as the ceiling.
- `signedAt` is the time of the last owner-signed change. Far in the future means an administrator stopped the key, and the signer refuses signed changes.
- `problem` says why the signer refuses the record even when enabled, or is `null`.
- If the signer has no record for this owner, `registration` becomes `null`. A `disable` with that answer also succeeds, because nothing is left to disable.
- If the record names another KMS key or agent, the answer is 409 and nothing is stored.

| HTTP | Meaning for registration |
| --- | --- |
| 405 | Registration is not configured. |
| 409 | The signer refused (the reason is included), or the key's state does not allow it. Sign again after fixing the cause; the nonce may be spent. |
| 502 | The outcome is unknown. Refresh, then sign the same change again. Repeat a register with the same account and limits. For a read, nothing changed. |
| 503 | The Lambda was not invoked. Nothing changed. |

## Errors and recovery

Errors normally contain a JSON object such as `{"error":"Key not found."}`. Check the HTTP status before parsing a success response.

| HTTP | Meaning and next step |
| --- | --- |
| 400, 405, 413, 415 | Check query parameters, body fields, method, size and content type. |
| 401 | Check the signing schema, nonce and clock. Obtain fresh authorization if needed. |
| 403 | Check the owner, origin, preview restrictions and service permissions. |
| 404 | Refresh status and verify the key ID. |
| 409 | Refresh status. The operation may be in progress or invalid for the current state. |
| 429 | Wait for the rate limit to clear or check the active key quota. |
| 500, 502, 503, 504 | Read the error and refresh status before any further mutation. The proxy's upstream timeout is 20 seconds. |

**Do not automatically retry a POST.** The registrar deduplicates creation by normalized owner and the exact request body. Even changing whitespace or property order changes that identity. After a timeout, check status. If the service reports an uncertain creation, wait for operator reconciliation. If it explicitly reports that the key exists but the address is unavailable, refresh and resubmit the identical body with fresh authorization. Never create a replacement while the original outcome is unknown.

Default limits are 30 requests per client per minute, five creates and 30 management changes per owner per hour, 30 sessions or reads per owner per hour, three active keys per owner and 30 across the service. Disabled keys count toward quota. Keys pending deletion do not. Canceling deletion requires an available owner slot.

## Implementation

See the [Vercel proxy](../api/ec2-keys.js), [HTTP handler](../tools/ec2-key-registrar/src/app.js), [registrar](../tools/ec2-key-registrar/src/service.js) and [operations guide](../tools/ec2-key-registrar/README.md).
