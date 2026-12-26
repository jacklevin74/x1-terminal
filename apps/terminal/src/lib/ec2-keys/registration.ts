import { type Address, bytesToHex, type Hex, isAddress, zeroAddress } from "viem";
import { ARBITRUM_CHAIN_ID } from "@/config/contracts";
import type { Ec2Key, Ec2ManageOp } from "./api";

/** Wire contract: x1-labs/hl-ws signer/API_KEYS_SIGNER.md, "Owner-signed registration". Any change breaks signatures. */
export const REGISTRATION_DOMAIN = {
	name: "X1ApiKeysRegistration",
	version: "1",
	chainId: ARBITRUM_CHAIN_ID,
} as const;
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
} as const;
export const CAP_CEILINGS = {
	maxGrossLev: 5,
	maxOrderUsd: 2500,
	maxLeverageSetting: 5,
	maxOrdersPerMin: 120,
} as const;
export type CapName = keyof typeof CAP_CEILINGS;
export const CAP_NAMES = Object.keys(CAP_CEILINGS) as CapName[];
export const DEXES = ["", "xyz"] as const;
export type RegistrationDex = (typeof DEXES)[number];
export type RegistrationAction = "register" | "update" | "enable" | "disable";
/** An empty cap or dex list means "not set": the signer's ceiling applies. */
export type RegistrationLimits = Record<CapName, string> & { dexes: RegistrationDex[] };
export type RegistrationBinding = { vault: Address | null; mainAccount: Address | null };
export type Ec2Registration = RegistrationBinding &
	RegistrationLimits & {
		registered: boolean;
		enabled: boolean;
		unconfirmed: ("register" | "limits" | "enabled")[];
	};
export type RegistrationMessage = Record<CapName, string> & {
	action: RegistrationAction;
	owner: Address;
	accountId: string;
	kmsKeyArn: string;
	agent: Address;
	vault: Address;
	mainAccount: Address;
	dexes: RegistrationDex[];
	nonce: string;
	timestamp: number;
};
export type RegistrationSignature = {
	account: Address;
	domain: typeof REGISTRATION_DOMAIN;
	types: typeof REGISTRATION_TYPES;
	primaryType: "ApiKeyRegistration";
	message: Omit<RegistrationMessage, "timestamp"> & { timestamp: bigint };
};
export type SignRegistration = (args: RegistrationSignature) => Promise<Hex>;

export const NO_LIMITS: RegistrationLimits = {
	maxGrossLev: "",
	maxOrderUsd: "",
	maxLeverageSetting: "",
	maxOrdersPerMin: "",
	dexes: [],
};
const DECIMAL = /^(0|[1-9][0-9]{0,8})(\.[0-9]{1,6})?$/,
	KEY_ARN = /^arn:aws:kms:us-east-2:698936856402:key\/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

export const isSignerKeyArn = (value: unknown): value is string => typeof value === "string" && KEY_ARN.test(value);
export function isValidCap(name: CapName, value: string) {
	return value === "" || (DECIMAL.test(value) && Number(value) > 0 && Number(value) <= CAP_CEILINGS[name]);
}
export function limitsOf(registration: Ec2Registration): RegistrationLimits {
	const { maxGrossLev, maxOrderUsd, maxLeverageSetting, maxOrdersPerMin, dexes } = registration;
	return { maxGrossLev, maxOrderUsd, maxLeverageSetting, maxOrdersPerMin, dexes };
}
const isBoundAddress = (value: unknown) => value === null || (typeof value === "string" && isAddress(value));

/** Returns the public registration state, or throws when the service sent something else. */
export function parseRegistration(value: unknown): Ec2Registration | null {
	if (value === undefined || value === null) return null;
	const r = value as Ec2Registration;
	if (
		typeof r.registered !== "boolean" ||
		typeof r.enabled !== "boolean" ||
		!isBoundAddress(r.vault) ||
		!isBoundAddress(r.mainAccount) ||
		!r.vault === !r.mainAccount ||
		CAP_NAMES.some((name) => typeof r[name] !== "string" || !(r[name] === "" || DECIMAL.test(r[name]))) ||
		!Array.isArray(r.dexes) ||
		r.dexes.some((d) => !DEXES.includes(d)) ||
		!Array.isArray(r.unconfirmed) ||
		r.unconfirmed.some((u) => !["register", "limits", "enabled"].includes(u))
	)
		throw Error("EC2 key service returned an invalid registration.");
	return {
		...limitsOf(r),
		registered: r.registered,
		enabled: r.enabled,
		vault: r.vault,
		mainAccount: r.mainAccount,
		unconfirmed: r.unconfirmed,
	};
}

/** Builds the exact message the owner signs. The nonce and timestamp are created here, in the browser. */
export function buildRegistrationMessage({
	action,
	owner,
	key,
	binding,
	limits,
	now = Date.now(),
}: {
	action: RegistrationAction;
	owner: Address;
	key: { id: string; agent: Address; kmsKeyArn?: string };
	binding: RegistrationBinding;
	limits: RegistrationLimits;
	now?: number;
}): RegistrationMessage {
	if (!isSignerKeyArn(key.kmsKeyArn)) throw Error("This key was not created in the signer account.");
	if (!binding.vault === !binding.mainAccount) throw Error("Choose the trading account for this key.");
	if (binding.mainAccount && binding.mainAccount.toLowerCase() !== owner.toLowerCase())
		throw Error("The main account must be the connected owner.");
	if (CAP_NAMES.some((name) => !isValidCap(name, limits[name])))
		throw Error("Limits must be positive numbers no higher than the signer's ceilings.");
	const { dexes, ...caps } = action === "enable" || action === "disable" ? NO_LIMITS : limits;
	return {
		action,
		owner: owner.toLowerCase() as Address,
		accountId: key.id,
		kmsKeyArn: key.kmsKeyArn,
		agent: key.agent.toLowerCase() as Address,
		vault: (binding.vault ?? zeroAddress).toLowerCase() as Address,
		mainAccount: (binding.mainAccount ?? zeroAddress).toLowerCase() as Address,
		maxGrossLev: caps.maxGrossLev,
		maxOrderUsd: caps.maxOrderUsd,
		maxLeverageSetting: caps.maxLeverageSetting,
		maxOrdersPerMin: caps.maxOrdersPerMin,
		dexes: [...dexes],
		nonce: bytesToHex(crypto.getRandomValues(new Uint8Array(16))).slice(2),
		timestamp: now,
	};
}
export function registrationTypedData(message: RegistrationMessage): RegistrationSignature {
	return {
		account: message.owner,
		domain: REGISTRATION_DOMAIN,
		types: REGISTRATION_TYPES,
		primaryType: "ApiKeyRegistration",
		message: { ...message, timestamp: BigInt(message.timestamp) },
	};
}

type RegistrationKey = Pick<Ec2Key, "state" | "kmsKeyArn" | "registration">;
export type RegistrationStep = "register" | "retry-register" | "enable" | "disable";
const isUsable = (key: RegistrationKey) => key.state !== "disabled" && key.state !== "pending_deletion";
const mayBeEnabled = (r: Ec2Registration) => r.enabled || r.unconfirmed.includes("enabled");

/** The signature the owner still has to give so that the signer matches the KMS key, or null when they agree. */
export function registrationStep(key: RegistrationKey): RegistrationStep | null {
	if (!key.kmsKeyArn) return null;
	const { registration } = key;
	if (!registration?.registered) {
		if (!isUsable(key)) return null;
		return registration ? "retry-register" : "register";
	}
	if (!isUsable(key)) return mayBeEnabled(registration) ? "disable" : null;
	return registration.enabled && !registration.unconfirmed.includes("enabled") ? null : "enable";
}
/** The registration change that belongs to a KMS change. The KMS change always runs first. */
export function registrationFollowUp(op: Ec2ManageOp, key: RegistrationKey): "enable" | "disable" | null {
	const { registration } = key;
	if (!key.kmsKeyArn || !registration?.registered) return null;
	if (op === "disable" || op === "delete") return mayBeEnabled(registration) ? "disable" : null;
	return op === "enable" ? "enable" : null;
}
export function registrationLabel(key: RegistrationKey) {
	const { registration } = key;
	if (!registration) return "Not registered";
	if (registration.unconfirmed.length) return "Not confirmed — sign again";
	if (registration.enabled) return isUsable(key) ? "Signing enabled" : "Still enabled — finish disabling";
	return "Registered, signing disabled";
}
