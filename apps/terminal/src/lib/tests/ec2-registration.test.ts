import { hashTypedData, verifyTypedData, zeroAddress } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { expect, it, vi } from "vitest";
import { type Ec2Key, parseEc2Keys, readEc2Registration, registerEc2Key } from "@/lib/ec2-keys/api";
import {
	buildReadMessage,
	buildRegistrationMessage,
	confirmationText,
	type Ec2Registration,
	isValidCap,
	NO_LIMITS,
	type RegistrationMessage,
	registrationStep,
	registrationTypedData,
	registrationWarning,
	signerChange,
} from "@/lib/ec2-keys/registration";

const account = privateKeyToAccount(`0x${"11".repeat(32)}`),
	owner = account.address,
	agent = `0x${"22".repeat(20)}` as const,
	vault = `0x${"33".repeat(20)}` as const,
	kmsKeyArn = "arn:aws:kms:us-east-2:698936856402:key/11111111-2222-3333-4444-555555555555";
const key: Ec2Key = {
	id: "3f2b8c1e-5d4a-4e6f-9a7b-0c1d2e3f4a5b",
	name: "X1 KMS",
	agent,
	createdAt: 1,
	validUntil: 9999999999999,
	state: "awaiting_approval",
	kmsKeyArn,
	registration: null,
};
const main = { vault: null, mainAccount: owner };
const state = { registered: true, enabled: false, unconfirmed: [] };
const registration: Ec2Registration = { ...NO_LIMITS, ...main, ...state, signedAt: null, problem: null };
const status = (over: Partial<Ec2Key> = {}, register = true) => ({
	version: 1,
	supported: true,
	region: "us-east-2",
	owner,
	canCreate: true,
	pending: 0,
	capabilities: { create: true, manage: true, sign: false, register },
	agents: [{ ...key, ...over }],
	updatedAgentId: key.id,
});

it("matches the test vector in hl-ws signer/API_KEYS_SIGNER.md", async () => {
	const message: RegistrationMessage = {
		action: "register",
		owner: "0x19E7E376E7C213B7E7e7e46cc70A5dD086DAff2A",
		accountId: "3f2b8c1e-5d4a-4e6f-9a7b-0c1d2e3f4a5b",
		kmsKeyArn,
		agent: "0x2222222222222222222222222222222222222222",
		vault: zeroAddress,
		mainAccount: "0x19E7E376E7C213B7E7e7e46cc70A5dD086DAff2A",
		maxGrossLev: "2.5",
		maxOrderUsd: "500",
		maxLeverageSetting: "3",
		maxOrdersPerMin: "",
		dexes: ["", "xyz"],
		nonce: "0123456789abcdef0123456789abcdef",
		timestamp: 1798243200000,
	};
	const data = registrationTypedData(message);
	expect(hashTypedData(data)).toBe("0x639783fac5d08d6428a9d70bdaac7b78ea977eda2cb701a99da4e883bfd18f59");
	expect(await account.signTypedData(data)).toBe(
		"0xcfe89b9d6a61908231fc484c3478d67638c2c782ad5e3c894c557bc5d7d275b22d55bd0ce5ea80360987193d5293535387b56495997b0369ee4e22f5fa2795231b",
	);
});
it("builds a fresh nonce and exactly one binding, and omits limits from enable and disable", () => {
	const limits = { ...NO_LIMITS, maxOrderUsd: "100", dexes: ["xyz" as const] };
	const build = (action: "register" | "enable", binding: Parameters<typeof buildRegistrationMessage>[0]["binding"]) =>
		buildRegistrationMessage({ action, owner, key, binding, limits, now: 5 });
	const first = build("register", main),
		second = build("enable", { vault, mainAccount: null });
	expect(first).toMatchObject({ maxOrderUsd: "100", dexes: ["xyz"], vault: zeroAddress, timestamp: 5 });
	expect(first.nonce).toMatch(/^[0-9a-f]{32}$/);
	expect(second.nonce).not.toBe(first.nonce);
	expect(second).toMatchObject({ maxOrderUsd: "", dexes: [], vault, mainAccount: zeroAddress });
	expect(() => build("register", { vault, mainAccount: owner })).toThrow("trading account");
	expect(() => build("register", { vault: null, mainAccount: null })).toThrow("trading account");
	expect(() => build("register", { vault: null, mainAccount: agent })).toThrow("connected owner");
	expect(() =>
		buildRegistrationMessage({
			action: "register",
			owner,
			key: { ...key, kmsKeyArn: kmsKeyArn.replace("698936856402", "938952892987") },
			binding: main,
			limits,
		}),
	).toThrow("signer account");
});
it("accepts only positive plain decimals up to the ceiling", () => {
	for (const value of ["", "1", "0.5", "2500"]) expect(isValidCap("maxOrderUsd", value)).toBe(true);
	for (const value of ["0", "-1", "1e3", "01", "2501", "1.", " 1", "NaN", "0.0000001"])
		expect(isValidCap("maxOrderUsd", value)).toBe(false);
});
it("posts exactly the signed message once and checks the confirmed state", async () => {
	const calls: RequestInit[] = [];
	const fetcher = vi.fn(async (_url, init) => {
		calls.push(init!);
		return new Response(JSON.stringify(status({ registration })));
	}) as typeof fetch;
	const args = {
		owner,
		key,
		binding: main,
		limits: NO_LIMITS,
		assertOwner: () => {},
		sign: (data: any) => account.signTypedData(data),
		fetcher,
	};
	const result = await registerEc2Key({ action: "register", ...args });
	expect(result.agents[0].registration).toEqual(registration);
	const { message, signature } = JSON.parse(calls[0].body as string);
	expect(await verifyTypedData({ address: owner, ...registrationTypedData(message), signature })).toBe(true);
	expect(
		await verifyTypedData({
			address: owner,
			...registrationTypedData({ ...message, maxOrderUsd: "2500" }),
			signature,
		}),
	).toBe(false);
	await expect(registerEc2Key({ action: "enable", ...args })).rejects.toThrow("not confirmed");
	expect(fetcher).toHaveBeenCalledTimes(2);
});
it("sends nothing when the owner changes while signing", async () => {
	const fetcher = vi.fn() as unknown as typeof fetch;
	let changed = false;
	const assertOwner = () => {
		if (changed) throw Error("Wallet changed");
	};
	const sign = async () => {
		changed = true;
		return "0x11" as const;
	};
	await expect(
		registerEc2Key({ action: "register", owner, key, binding: main, limits: NO_LIMITS, sign, assertOwner, fetcher }),
	).rejects.toThrow("Wallet changed");
	expect(fetcher).not.toHaveBeenCalled();
});
it("parses registration only when the service supports it, and refuses malformed state", () => {
	expect(parseEc2Keys(status({ registration }), owner).agents[0]).toMatchObject({ kmsKeyArn, registration });
	expect(parseEc2Keys(status({ registration }, false), owner).agents[0]).not.toHaveProperty("kmsKeyArn");
	expect(parseEc2Keys(status({ kmsKeyArn: "arn:aws:kms:x" }), owner).agents[0]).not.toHaveProperty("kmsKeyArn");
	for (const bad of [{ enabled: "yes" }, { vault }, { dexes: ["other"] }, { maxOrderUsd: 5 }, { unconfirmed: null }])
		expect(() => parseEc2Keys(status({ registration: { ...registration, ...bad } as any }), owner)).toThrow(
			"invalid registration",
		);
});
it("derives the next signature from the KMS and registration state", () => {
	const at = (state: Ec2Key["state"], r: Partial<Ec2Registration> | null) =>
		registrationStep({ ...key, state, registration: r && { ...registration, ...r } });
	expect(registrationStep({ ...key, registration: undefined })).toBeNull();
	expect(at("awaiting_approval", null)).toBe("register");
	expect(at("disabled", null)).toBeNull();
	expect(at("awaiting_approval", { registered: false, unconfirmed: ["register"] })).toBe("retry-register");
	expect(at("awaiting_approval", {})).toBe("enable");
	expect(at("awaiting_approval", { unconfirmed: ["register"] })).toBe("enable");
	expect(at("awaiting_approval", { enabled: true })).toBeNull();
	expect(at("awaiting_approval", { enabled: true, unconfirmed: ["enabled"] })).toBe("enable");
	expect(at("disabled", { enabled: true })).toBe("disable");
	expect(at("pending_deletion", { unconfirmed: ["enabled"] })).toBe("disable");
	const enabled = { ...key, registration: { ...registration, enabled: true } };
	expect(signerChange("disable", enabled)).toBe("disable");
	expect(signerChange("delete", enabled)).toBe("disable");
	expect(signerChange("rename", enabled)).toBeNull();
	expect(signerChange("cancel-delete", enabled)).toBeNull();
	expect(signerChange("disable", { ...key, registration })).toBeNull();
	expect(signerChange("disable", { ...key, registration: { ...registration, unconfirmed: ["enabled"] } })).toBe(
		"disable",
	);
	expect(signerChange("enable", { ...key, registration })).toBe("enable");
	expect(confirmationText("delete", enabled)).toMatch(/2 times.*disable signing at the signer, then for the KMS key/);
	expect(confirmationText("enable", { ...enabled, kmsKeyArn: undefined })).toMatch(
		/3 times.*read the signer details, then for the KMS key, then to enable/,
	);
	expect(confirmationText("rename", enabled)).toContain("your owner wallet signature");
});
it("accepts the public registration state without details and drops details that came without a key ARN", () => {
	const publicKey = parseEc2Keys(status({ kmsKeyArn: undefined, registration: state as any }), owner).agents[0];
	expect(publicKey.registration).toEqual(state);
	expect(publicKey).not.toHaveProperty("kmsKeyArn");
	expect(parseEc2Keys(status({ kmsKeyArn: undefined, registration }), owner).agents[0].registration).toEqual(state);
	expect(registrationWarning(publicKey)).toBeNull();
	expect(registrationWarning({ ...key, registration: { ...registration, problem: "invalid maxOrderUsd" } })).toContain(
		"invalid maxOrderUsd",
	);
	expect(registrationWarning({ ...key, registration: { ...registration, signedAt: 9999999999999 } })).toContain(
		"Locked by an administrator",
	);
	expect(registrationWarning({ ...key, registration: { ...registration, signedAt: Date.now() } })).toBeNull();
});
it("signs a read that names only the owner and record, and returns the live state", async () => {
	const message = buildReadMessage(owner, key.id, 5);
	expect({ ...message, nonce: "" }).toEqual({
		...NO_LIMITS,
		action: "read",
		owner: owner.toLowerCase(),
		accountId: key.id,
		kmsKeyArn: "",
		agent: zeroAddress,
		vault: zeroAddress,
		mainAccount: zeroAddress,
		nonce: "",
		timestamp: 5,
	});
	const vector = registrationTypedData({
		...message,
		nonce: "fedcba9876543210fedcba9876543210",
		timestamp: 1798243200000,
	});
	expect(hashTypedData(vector)).toBe("0x845314729579c172cad398e67475c6522d67c55dcf99f0d10596aa392c54aeb7");
	expect(await account.signTypedData(vector)).toBe(
		"0x61660a5fa14bb1b1f8e001446e342c1859f67e280c13448e115635ca53908a8e1a5890f102c6ed97e9d7972f3668c52b6c0da2b75d9f44fcf119d8b2dd886ee41c",
	);
	const live = { ...registration, enabled: true, maxOrderUsd: "50" },
		sign = vi.fn((data: any) => account.signTypedData(data)),
		reply = (over: object) => vi.fn(async () => new Response(JSON.stringify({ ...status(), ...over }))) as typeof fetch;
	const args = { owner, id: key.id, sign, assertOwner: () => {} };
	const result = await readEc2Registration({ ...args, fetcher: reply(status({ registration: live })) });
	expect(result.agents[0].registration).toEqual(live);
	expect(sign.mock.calls[0][0].message.action).toBe("read");
	await expect(readEc2Registration({ ...args, fetcher: reply({ updatedAgentId: undefined }) })).rejects.toThrow(
		"not confirmed",
	);
});
