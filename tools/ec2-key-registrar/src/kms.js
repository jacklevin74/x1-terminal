import {
	CancelKeyDeletionCommand,
	CreateKeyCommand,
	DisableKeyCommand,
	EnableKeyCommand,
	GetPublicKeyCommand,
	KMSClient,
	ScheduleKeyDeletionCommand,
} from "@aws-sdk/client-kms";
import { GetCallerIdentityCommand, STSClient } from "@aws-sdk/client-sts";
import { fromInstanceMetadata, fromTemporaryCredentials } from "@aws-sdk/credential-providers";

export const REGION = "us-east-2";
export const SESSION_NAME = "x1-ec2-keys";
/** The account that owns hl-api-keys-signer. Keys created there must carry the signer's key policy. */
export const SIGNER_ACCOUNT = "698936856402";
const ROLE = /^arn:aws:iam::(\d{12}):role\/(x1-ec2-key-registrar|x1-ec2-key-lifecycle|hl-api-keys-signer)$/;
const KEY_ARN = /^arn:aws:kms:us-east-2:(\d{12}):key\/[a-f0-9-]{36}$/;

export class KmsDenied extends Error {}
export class KmsState extends Error {}
/** AWS definitively refused CreateKey (validation or permission): no key exists, nothing is billable. */
export class KmsRejected extends Error {}
const DEFINITE_CREATE_FAILURES = new Set([
	"AccessDeniedException",
	"MalformedPolicyDocumentException",
	"TagException",
	"ValidationException",
	"InvalidArnException",
	"UnsupportedOperationException",
	"LimitExceededException",
]);

export function parseRole(arn, name) {
	const match = ROLE.exec(arn ?? "");
	if (!match || match[2] !== name) throw Error(`Role ${name} is not configured`);
	return { arn, account: match[1], name };
}
/** Throws unless the caller identity is the expected assumed role in the expected account. */
export function checkIdentity(identity, role) {
	if (
		identity?.Account !== role.account ||
		identity?.Arn !== `arn:aws:sts::${role.account}:assumed-role/${role.name}/${SESSION_NAME}`
	)
		throw Error(`KMS identity check failed for ${role.name}`);
	return true;
}
const signerStatements = (signerRoleArn) => [
	{
		Sid: "SignerMaySign",
		Effect: "Allow",
		Principal: { AWS: signerRoleArn },
		Action: ["kms:Sign", "kms:GetPublicKey", "kms:DescribeKey"],
		Resource: "*",
	},
	{
		Sid: "OnlyTheSignerMaySign",
		Effect: "Deny",
		Principal: "*",
		Action: "kms:Sign",
		Resource: "*",
		Condition: { ArnNotEquals: { "aws:PrincipalArn": signerRoleArn } },
	},
];
/**
 * Resolves the role ARNs into one consistent target. Throws rather than create keys nobody can sign with:
 * the signer account requires a signer role, and every role except the legacy one must be in the same account.
 * legacyLifecycle keeps keys created earlier in another account manageable after the target account changes.
 */
export function kmsTarget({ registrarRoleArn, lifecycleRoleArn, signerRoleArn, legacyLifecycleRoleArn }) {
	const registrar = parseRole(registrarRoleArn, "x1-ec2-key-registrar"),
		lifecycle = parseRole(lifecycleRoleArn, "x1-ec2-key-lifecycle"),
		signer = signerRoleArn ? parseRole(signerRoleArn, "hl-api-keys-signer") : null,
		legacyLifecycle = legacyLifecycleRoleArn ? parseRole(legacyLifecycleRoleArn, "x1-ec2-key-lifecycle") : null;
	if (registrar.account !== lifecycle.account || (signer && signer.account !== registrar.account))
		throw Error("Roles must be in one account");
	if (registrar.account === SIGNER_ACCOUNT && !signer)
		throw Error("X1_SIGNER_ROLE_ARN is required when keys are created in the signer account");
	if (legacyLifecycle?.account === lifecycle.account)
		throw Error("The legacy lifecycle role must be in another account");
	return { registrar, lifecycle, signer, legacyLifecycle };
}
/** The lifecycle role that manages this key, chosen by the key's own account. */
export function lifecycleRoleFor(target, arn) {
	const account = KEY_ARN.exec(arn ?? "")?.[1];
	const role = [target.lifecycle, target.legacyLifecycle].find((r) => r && r.account === account);
	if (!role) throw new KmsDenied("No lifecycle role is configured for this key's account.");
	return role;
}
/**
 * Key policy set at CreateKey time, so the registrar never needs kms:PutKeyPolicy.
 * Statement 1 keeps the account (IAM administrators) in control, so the key can always be recovered.
 * The registrar is denied kms:PutKeyPolicy, so KMS's lockout safety check would always refuse;
 * CreateKey therefore sets BypassPolicyLockoutSafetyCheck, which the registrar's IAM policy allows only on CreateKey.
 * Statement 2 is the only grant the lifecycle role has: its IAM policy contains no KMS Allow,
 * so tagging some other key can never bring it into the lifecycle role's reach.
 * With signerRoleArn the document equals "Required key policy" in x1-labs/hl-ws signer/API_KEYS_SIGNER.md: that role
 * may sign, and kms:Sign is denied to every other principal, including the account's administrators.
 */
export function keyPolicy(account, lifecycleRoleArn, signerRoleArn) {
	return JSON.stringify({
		Version: "2012-10-17",
		Id: "x1-terminal-ec2-api-key",
		Statement: [
			{
				Sid: "EnableIamPolicies",
				Effect: "Allow",
				Principal: { AWS: `arn:aws:iam::${account}:root` },
				Action: "kms:*",
				Resource: "*",
			},
			...(signerRoleArn ? signerStatements(signerRoleArn) : []),
			{
				Sid: "LifecycleOnly",
				Effect: "Allow",
				Principal: { AWS: lifecycleRoleArn },
				Action: ["kms:DescribeKey", "kms:DisableKey", "kms:EnableKey", "kms:CancelKeyDeletion"],
				Resource: "*",
			},
			{
				Sid: "LifecycleScheduleDeletion",
				Effect: "Allow",
				Principal: { AWS: lifecycleRoleArn },
				Action: "kms:ScheduleKeyDeletion",
				Resource: "*",
				Condition: {
					NumericGreaterThanEquals: { "kms:ScheduleKeyDeletionPendingWindowInDays": "7" },
					NumericLessThanEquals: { "kms:ScheduleKeyDeletionPendingWindowInDays": "30" },
				},
			},
		],
	});
}
export function keyTags({ env, owner, id, request }) {
	return [
		{ TagKey: "app", TagValue: "x1-terminal" },
		{ TagKey: "purpose", TagValue: "ec2-api-key" },
		{ TagKey: "env", TagValue: env },
		{ TagKey: "owner", TagValue: owner },
		{ TagKey: "record", TagValue: id },
		{ TagKey: "request", TagValue: request },
	];
}
const mapError = (error) => {
	const name = error?.name ?? "";
	if (name === "AccessDeniedException" || name === "AccessDenied")
		return new KmsDenied("AWS refused this key operation.");
	if (name === "KMSInvalidStateException" || name === "DisabledException")
		return new KmsState("The key is not in a state that allows this change.");
	return error;
};

export function kmsAdapter({
	registrarRoleArn,
	lifecycleRoleArn,
	signerRoleArn,
	legacyLifecycleRoleArn,
	env = "prod",
}) {
	const target = kmsTarget({ registrarRoleArn, lifecycleRoleArn, signerRoleArn, legacyLifecycleRoleArn });
	const { registrar, lifecycle, signer, legacyLifecycle } = target;
	if (!["prod", "dev"].includes(env)) throw Error("Key env must be prod or dev");
	if (process.env.AWS_ACCESS_KEY_ID || process.env.AWS_SECRET_ACCESS_KEY)
		throw Error("Static credentials are not permitted");
	const master = fromInstanceMetadata({ timeout: 2000, maxRetries: 1 });
	const assume = (role) =>
		fromTemporaryCredentials({
			masterCredentials: master,
			params: { RoleArn: role.arn, RoleSessionName: SESSION_NAME, DurationSeconds: 3600 },
			clientConfig: { region: REGION },
		});
	const registrarCredentials = assume(registrar);
	const lifecycles = [lifecycle, legacyLifecycle].filter(Boolean).map((role) => {
		const credentials = assume(role);
		return { role, credentials, kms: new KMSClient({ region: REGION, maxAttempts: 1, credentials }) };
	});
	const lifecycleKms = (arn) => {
		const role = lifecycleRoleFor(target, arn);
		return lifecycles.find((l) => l.role === role).kms;
	};
	const registrarKms = new KMSClient({ region: REGION, maxAttempts: 1, credentials: registrarCredentials });
	const send = async (client, command) => {
		try {
			return await client.send(command);
		} catch (error) {
			throw mapError(error);
		}
	};
	return {
		registrarCredentials,
		async verifyIdentity() {
			for (const [role, credentials] of [
				[registrar, registrarCredentials],
				...lifecycles.map((l) => [l.role, l.credentials]),
			]) {
				const sts = new STSClient({ region: REGION, maxAttempts: 1, credentials });
				checkIdentity(await sts.send(new GetCallerIdentityCommand({})), role);
			}
		},
		async create({ id, request, owner }) {
			let out;
			try {
				out = await registrarKms.send(
					new CreateKeyCommand({
						KeySpec: "ECC_SECG_P256K1",
						KeyUsage: "SIGN_VERIFY",
						MultiRegion: false,
						BypassPolicyLockoutSafetyCheck: true,
						Description: "X1 Terminal EC2 managed API key",
						Policy: keyPolicy(registrar.account, lifecycle.arn, signer?.arn),
						Tags: keyTags({ env, owner, id, request }),
					}),
				);
			} catch (error) {
				if (DEFINITE_CREATE_FAILURES.has(error?.name) && error?.$metadata?.httpStatusCode === 400)
					throw new KmsRejected(error.name);
				throw error;
			}
			return { arn: out.KeyMetadata?.Arn, requestId: out.$metadata?.requestId };
		},
		async publicKey(arn) {
			const out = await send(registrarKms, new GetPublicKeyCommand({ KeyId: arn }));
			return { spki: out.PublicKey, spec: out.KeySpec, usage: out.KeyUsage };
		},
		async disable(arn) {
			await send(lifecycleKms(arn), new DisableKeyCommand({ KeyId: arn }));
		},
		async enable(arn) {
			await send(lifecycleKms(arn), new EnableKeyCommand({ KeyId: arn }));
		},
		async scheduleDeletion(arn, days) {
			const out = await send(
				lifecycleKms(arn),
				new ScheduleKeyDeletionCommand({ KeyId: arn, PendingWindowInDays: days }),
			);
			return { deletionDate: out.DeletionDate ? new Date(out.DeletionDate).getTime() : null };
		},
		async cancelDeletion(arn) {
			await send(lifecycleKms(arn), new CancelKeyDeletionCommand({ KeyId: arn }));
		},
	};
}
