# API key management

Open [API Keys](https://x1-terminal-20261029.vercel.app/api_keys) and connect the owner wallet. The [route](../apps/terminal/src/routes/api_keys.tsx) mounts the API wallet page in management mode. It offers two ways to obtain an agent address.

- **Local wallet** — Generate uses viem in the browser. Save the private key securely before leaving, or supply an existing public address.
- **EC2 KMS key** — The owner requests a billable AWS KMS key. The private key stays in KMS. The page receives an agent address and public metadata. There is no private key download.

## Which service creates the key?

The browser calls the same-origin [Vercel function](../api/ec2-keys.js). It forwards authenticated requests over HTTPS to the configured EC2 key service through CloudFront. Caddy forwards them to the [registrar](../tools/ec2-key-registrar/src/service.js) on EC2. That service calls AWS KMS in us-east-2. The implementation uses no AWS Lambda function for key creation. Registration with the signer goes through one, see below. The separate copybot API and the /keys demo are outside this flow.

The proxy reads EC2_KEYS_URL and EC2_KEYS_PROXY_SECRET on the server. It checks the request origin and signs the method, path, query, timestamp and body hash with HMAC-SHA256. The registrar verifies the proxy signature and checks the owner's authorization separately. Keep production and preview secrets separate. Previews normally allow status reads only.

## HTTP contract

See the [EC2 keys API reference](ec2-keys-api.md) for request and response examples, signing fields, limits and error recovery.

The [client](../apps/terminal/src/lib/ec2-keys/api.ts) uses `/api/ec2-keys?op=<operation>&owner=<connected-wallet-address>`. The owner is a 0x-prefixed address. Use JSON for POST requests.

| Method | Operation | Purpose |
| --- | --- | --- |
| GET | status | Read public agents, region, capabilities, pending operations and creation eligibility. With a read session, also signer details |
| POST | session | Open a 15-minute read session with one owner signature |
| GET | nonce | Obtain a single-use nonce valid for five minutes and the typed signing schema |
| POST | create | Submit `{owner,name,days}` with 7, 30 or 90 days of agent validity |
| POST | rename, disable, enable | Manage an owner-scoped record by opaque ID |
| POST | delete, cancel-delete | Schedule KMS deletion with a 7–30 day window or cancel it |
| POST | registration | Relay an owner-signed registration or read to the signer |

## Creation and approval

1. The browser validates the nonce response. The owner signs an EIP-712 Request under X1Ec2KeyCreation version 1. The message binds the action, owner target, nonce, timestamp and Keccak-256 hash of the exact JSON body. The browser sends the nonce, timestamp and signature in X-Auth.
2. The registrar validates the owner, nonce, limits and request state. The [KMS adapter](../tools/ec2-key-registrar/src/kms.js) uses temporary role credentials to call [CreateKey](https://docs.aws.amazon.com/kms/latest/APIReference/API_CreateKey.html) with ECC_SECG_P256K1, SIGN_VERIFY and MultiRegion set to false. KMS generates the key pair.
3. The registrar calls [GetPublicKey](https://docs.aws.amazon.com/kms/latest/APIReference/API_GetPublicKey.html), validates the public key and derives the Ethereum agent address. The client matches createdAgentId to the returned agent. If creation times out, refresh status before trying again to avoid duplicate charges.
4. **Authorize on Hyperliquid** requires separate owner confirmation. The browser submits approveAgent through the Hyperliquid exchange API and checks extraAgents through the info API. The registrar advertises sign=false. Creating a key neither starts a bot nor grants trading authorization.
5. If the registrar advertises register=true, **Register with signer** and then **Enable signing** each ask for an owner signature (X1ApiKeysRegistration version 1, on Arbitrum). The EC2 service relays it unchanged to a Lambda in the signer account, which verifies it. **Disable** and **Delete** ask for the signer signature first and the KMS signature second. **Refresh signer** reads the live signer record. See [Register with the signer](ec2-keys-api.md#register-with-the-signer).

Agent expiry does not delete the KMS key. Remove the agent on Hyperliquid separately when retiring a key. See the [registrar operations guide](../tools/ec2-key-registrar/README.md) for lifecycle and recovery procedures.

## Read-only deployment check

Load /api_keys directly and refresh it. Verify that the API wallet management view renders. Query status with a public test address and check that the response is JSON for the requested owner with supported=true and region=us-east-2. This checks routing and service availability without creating a key or signing a transaction.
