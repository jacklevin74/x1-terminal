import { ethers } from "ethers";

/**
 * The owner-signed `read` action of hl-api-keys-registrar: the live controller record, administrators' edits included.
 * Wire contract: x1-labs/hl-ws signer/API_KEYS_SIGNER.md, "Read". The message names only owner and accountId.
 */
export const CAPS = ["maxGrossLev", "maxOrderUsd", "maxLeverageSetting", "maxOrdersPerMin"];
/** Safe to show: the Lambda's text never holds an ARN, and this makes sure of it. */
export const publicReason = (reason) => (/arn:/.test(reason) ? "invalid request" : reason.slice(0, 160));
const DECIMAL = /^(0|[1-9][0-9]{0,8})(\.[0-9]{1,6})?$/;
const DEXES = ["", "xyz"];
// Only an administrator can store an empty list. Signed limits cannot say "no market": there [] means every market.
const NO_MARKET = "no market is allowed. Signing new limits replaces this";
const lower = (value) => (typeof value === "string" ? value.toLowerCase() : null);
const addressOrNull = (value) => (ethers.isAddress(value) ? value.toLowerCase() : null);

/** Shape check of a successful reply. Throws when it is not the record that was asked for. */
export function checkReadReply(result, message) {
	const r = result.record;
	if (
		result.action !== "read" ||
		result.accountId !== message.accountId ||
		!r ||
		typeof r !== "object" ||
		r.accountId !== message.accountId ||
		lower(r.owner) !== message.owner.toLowerCase() ||
		typeof r.enabled !== "boolean" ||
		!r.caps ||
		typeof r.caps !== "object"
	)
		throw Error("Unexpected registrar response");
	return result;
}

/** True when the record is for this key and names a trading account. */
export const recordMatches = (record, arn, agent) =>
	record.kmsKeyArn === arn &&
	lower(record.agent) === agent.toLowerCase() &&
	!!(addressOrNull(record.vault) || addressOrNull(record.mainAccount));

/** The registration state to store. A vault record's mainAccount is informational, so only the binding is kept. */
export function registrationFromRecord(record, now) {
	const vault = addressOrNull(record.vault);
	const cap = (name) => {
		if (record.caps[name] === null || record.caps[name] === undefined) return "";
		const value = String(record.limits?.[name] ?? record.caps[name]);
		return DECIMAL.test(value) && Number(value) > 0 ? value : "";
	};
	const dexes = Array.isArray(record.dexes) ? DEXES.filter((dex) => record.dexes.includes(dex)) : [];
	const noMarket = Array.isArray(record.dexes) && !dexes.length ? NO_MARKET : null;
	return {
		vault,
		mainAccount: vault ? null : addressOrNull(record.mainAccount),
		...Object.fromEntries(CAPS.map((name) => [name, cap(name)])),
		dexes,
		registered: true,
		enabled: record.enabled,
		unconfirmed: [],
		signedAt: Number.isSafeInteger(record.signedAt) ? record.signedAt : null,
		problem: typeof record.problem === "string" ? publicReason(record.problem) : noMarket,
		updatedAt: now,
	};
}
