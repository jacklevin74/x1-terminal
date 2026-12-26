import { InvokeCommand, LambdaClient } from "@aws-sdk/client-lambda";
import { ethers } from "ethers";
import { REGION, SIGNER_ACCOUNT } from "./kms.js";
import { CAPS, checkReadReply } from "./signer-record.js";

/**
 * Owner-signed registration with hl-api-keys-registrar in the signer account. Wire contract: x1-labs/hl-ws
 * signer/API_KEYS_SIGNER.md, "Owner-signed registration". The Lambda verifies the signature itself; this service only
 * relays {message, signature}, so changing any signed field here makes the Lambda refuse the request.
 */
export const REGISTRATION_DOMAIN = { name: "X1ApiKeysRegistration", version: "1", chainId: 42161 };
export const REGISTRATION_TYPES = {
	ApiKeyRegistration: [
		{ name: "action", type: "string" },
		{ name: "owner", type: "address" },
		{ name: "accountId", type: "string" },
		{ name: "kmsKeyArn", type: "string" },
		{ name: "agent", type: "address" },
		{ name: "vault", type: "address" },
		{ name: "mainAccount", type: "address" },
		{ name: "maxGrossLev", type: "string" },
		{ name: "maxOrderUsd", type: "string" },
		{ name: "maxLeverageSetting", type: "string" },
		{ name: "maxOrdersPerMin", type: "string" },
		{ name: "dexes", type: "string[]" },
		{ name: "nonce", type: "string" },
		{ name: "timestamp", type: "uint64" },
	],
};
export const REGISTRATION_ACTIONS = ["register", "update", "enable", "disable", "read"];
const FRESH_MS = 300_000;
const FIELDS = REGISTRATION_TYPES.ApiKeyRegistration.map((f) => f.name)
	.sort()
	.join();
const SIGNER_KEY_ARN = new RegExp(`^arn:aws:kms:${REGION}:${SIGNER_ACCOUNT}:key/[a-f0-9-]{36}$`);
const FUNCTION_ARN = new RegExp(`^arn:aws:lambda:${REGION}:${SIGNER_ACCOUNT}:function:hl-api-keys-registrar$`);

export const registrable = (arn) => SIGNER_KEY_ARN.test(arn ?? "");

/** The invocation definitely did not run, so the signed request changed nothing. */
export class RegistrarUnavailable extends Error {}

/** Shape check of the relayed envelope. Returns null when malformed; the Lambda repeats every check. */
export function parseRegistration(raw) {
	let body;
	try {
		body = JSON.parse(raw);
	} catch {
		return null;
	}
	if (!body || typeof body !== "object" || Object.keys(body).sort().join() !== "message,signature") return null;
	const { message: m, signature } = body;
	if (!m || typeof m !== "object" || Array.isArray(m) || Object.keys(m).sort().join() !== FIELDS) return null;
	const { dexes, timestamp, ...strings } = m;
	if (
		Object.values(strings).some((v) => typeof v !== "string") ||
		!Array.isArray(dexes) ||
		dexes.some((d) => typeof d !== "string") ||
		!Number.isSafeInteger(timestamp) ||
		!REGISTRATION_ACTIONS.includes(m.action) ||
		![m.owner, m.agent, m.vault, m.mainAccount].every((a) => ethers.isAddress(a)) ||
		!/^[a-f0-9]{32}$/.test(m.nonce) ||
		typeof signature !== "string" ||
		!/^0x[a-fA-F0-9]{130}$/.test(signature)
	)
		return null;
	return { message: m, signature };
}
export const isFresh = (message, now) => Math.abs(now - message.timestamp) <= FRESH_MS;
/** Address that signed the message, or null. */
export function registrationSigner({ message, signature }) {
	try {
		return ethers.verifyTypedData(REGISTRATION_DOMAIN, REGISTRATION_TYPES, message, signature).toLowerCase();
	} catch {
		return null;
	}
}

const NOT_RUN = new Set([
	"AccessDeniedException",
	"ResourceNotFoundException",
	"TooManyRequestsException",
	"InvalidRequestContentException",
	"RequestTooLargeException",
]);
/** Invokes the Lambda once. A retry of a request that was applied would be refused as a used nonce. */
export function registrationAdapter({ functionArn, credentials, client }) {
	if (!FUNCTION_ARN.test(functionArn ?? "")) throw Error("Registration function is not configured");
	const lambda = client ?? new LambdaClient({ region: REGION, maxAttempts: 1, credentials });
	return {
		async invoke({ message, signature }) {
			let out;
			try {
				out = await lambda.send(
					new InvokeCommand({
						FunctionName: functionArn,
						InvocationType: "RequestResponse",
						Payload: Buffer.from(JSON.stringify({ message, signature })),
					}),
					{ abortSignal: AbortSignal.timeout(16_000) },
				);
			} catch (error) {
				if (NOT_RUN.has(error?.name)) throw new RegistrarUnavailable(error.name);
				throw error;
			}
			if (out.FunctionError) throw Error("Registrar failed");
			const result = JSON.parse(Buffer.from(out.Payload ?? []).toString("utf8"));
			if (result?.ok === true) {
				if (message.action === "read") return checkReadReply(result, message);
				if (
					result.action !== message.action ||
					result.accountId !== message.accountId ||
					typeof result.enabled !== "boolean"
				)
					throw Error("Unexpected registrar response");
				return result;
			}
			// "registrar error" is the Lambda's own word for an unknown outcome.
			if (result?.ok !== false || typeof result.reason !== "string" || result.reason === "registrar error")
				throw Error("Registrar outcome unknown");
			return { ok: false, reason: result.reason };
		},
	};
}

const orNull = (address) => (address === ethers.ZeroAddress ? null : address.toLowerCase());
const signedValues = (m) => ({
	vault: orNull(m.vault),
	mainAccount: orNull(m.mainAccount),
	...Object.fromEntries(CAPS.map((name) => [name, m[name]])),
	dexes: m.dexes,
});
/** True when the signer may accept this key: enabled, or an enable or disable with an unknown outcome. */
export const mayBeEnabled = (registration) =>
	!!registration && (registration.enabled || registration.unconfirmed.includes("enabled"));
/** True when a repeated register asks for exactly what the unconfirmed one did. */
export const sameRegistration = (stored, message) => {
	const wanted = signedValues(message);
	return Object.keys(wanted).every((name) => JSON.stringify(stored[name]) === JSON.stringify(wanted[name]));
};
/**
 * Last known controller record after a confirmed request. "" and [] mean "not set: the signer's ceiling applies".
 * `unconfirmed` lists what an earlier request with an unknown outcome may have changed.
 */
export function confirmedRegistration(previous, message, result, now) {
	const setsLimits = message.action === "register" || message.action === "update";
	const values = signedValues(message);
	if (setsLimits)
		for (const name of CAPS)
			if (values[name] !== "" && Number.isFinite(result.limits?.[name])) values[name] = String(result.limits[name]);
	const base = setsLimits ? values : previous?.registered ? previous : { ...values, unconfirmed: ["limits"] };
	const pending = (setsLimits ? previous?.unconfirmed : base.unconfirmed) ?? [];
	const confirmed = setsLimits ? "limits" : "enabled";
	return {
		...base,
		registered: true,
		enabled: result.enabled,
		unconfirmed: message.action === "register" ? [] : pending.filter((p) => p !== "register" && p !== confirmed),
		signedAt: message.timestamp,
		updatedAt: now,
	};
}
export function unconfirmedRegistration(previous, message, now) {
	if (message.action === "register" && !previous?.registered)
		return { ...signedValues(message), registered: false, enabled: false, unconfirmed: ["register"], updatedAt: now };
	if (!previous?.registered) {
		// Not known here, yet the signer may hold it and have enabled it: assume so until a read or change confirms.
		if (message.action !== "enable") return previous;
		const unconfirmed = ["register", "limits", "enabled"];
		return { ...signedValues(message), registered: true, enabled: false, unconfirmed, updatedAt: now };
	}
	const what = message.action === "update" ? "limits" : "enabled";
	return { ...previous, unconfirmed: [...new Set([...previous.unconfirmed, what])] };
}
