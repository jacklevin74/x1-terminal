import { Modal, ModalContent, ModalFooter, ModalHeader, ModalPopup, ModalTitle } from "@hypeterminal/ui";
import { CheckIcon, CloudIcon, CopyIcon } from "@phosphor-icons/react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { type Address, zeroAddress } from "viem";
import { useConnection, useSwitchChain, useWalletClient } from "wagmi";
import { ARBITRUM_CHAIN_ID } from "@/config/contracts";
import { useCopyToClipboard } from "@/hooks/ui/use-copy-to-clipboard";
import { useTradingAccess } from "@/hooks/use-trading-access";
import { cn } from "@/lib/cn";
import {
	createEc2Key,
	EC2_UNAVAILABLE,
	type Ec2Key,
	type Ec2KeysStatus,
	type Ec2ManageOp,
	type Ec2Session,
	ec2AgentName,
	getEc2Keys,
	manageEc2Key,
	openEc2Session,
	readEc2Registration,
	registerEc2Key,
} from "@/lib/ec2-keys/api";
import {
	confirmationText,
	hasDetails,
	limitsOf,
	NO_LIMITS,
	type RegistrationBinding,
	type RegistrationChange,
	type RegistrationLimits,
	type RegistrationStep,
	registrationLabel,
	registrationStep,
	registrationWarning,
	signerChange,
} from "@/lib/ec2-keys/registration";
import { useExchange, useHyperliquid, useInfo } from "@/lib/hyperliquid";
import { agentApprovalCurrent } from "@/lib/trade/api-wallets";
import { ApiSelect } from "./api-select";
import {
	apiCard,
	apiControlButton,
	apiDangerButton,
	apiError,
	apiField,
	apiLabel,
	apiMessage,
	apiPrimaryButton,
	apiTextAction,
	apiWarningButton,
} from "./api-styles";
import { KmsRegistrationModal } from "./kms-registration-modal";

const OP_TITLE: Record<Ec2ManageOp, string> = {
	rename: "Rename",
	disable: "Disable",
	enable: "Enable",
	delete: "Delete",
	"cancel-delete": "Cancel deletion",
};
const OP_DONE: Record<Ec2ManageOp, string> = {
	rename: "Key renamed.",
	disable: "KMS key disabled. It cannot sign until you enable it.",
	enable: "KMS key enabled.",
	delete: "KMS key deletion scheduled. Remove its Hyperliquid API wallet below as well.",
	"cancel-delete": "Deletion cancelled. The key stays disabled until you enable it.",
};
const REGISTRATION_PROMPT: Record<RegistrationChange, string> = {
	register: "Confirm the signer registration in your owner wallet. The key stays disabled until you enable signing.",
	update: "Confirm the new signer limits in your owner wallet.",
	enable: "Confirm enabling this key at the signer in your owner wallet.",
	disable: "Confirm disabling this key at the signer in your owner wallet.",
};
const REGISTRATION_DONE: Record<RegistrationChange, string> = {
	register: "Key registered with the signer, disabled. Enable signing when you are ready.",
	update: "Signer limits updated.",
	enable: "Signing enabled within the registered limits.",
	disable: "Signing disabled at the signer.",
};
const STEP_LABEL: Record<RegistrationStep, string> = {
	register: "Register with signer",
	"retry-register": "Retry registration",
	enable: "Enable signing",
	disable: "Finish disabling",
};
const FINISH_LABEL = { disable: "Finish disabling", delete: "Finish deleting" } as const;
type Pending = { op: Ec2ManageOp; key: Ec2Key };
type Unfinished = { op: "disable" | "delete"; id: string };
type SignedValues = { binding: RegistrationBinding; limits: RegistrationLimits };
type Change =
	| { action: "create" }
	| { action: "approve"; key: Ec2Key }
	| { action: "manage"; key: Ec2Key; op: Ec2ManageOp }
	| { action: "details"; key: Ec2Key }
	| { action: "read"; key: Ec2Key }
	| { action: "register"; key: Ec2Key; change: RegistrationChange; values?: SignedValues };
const reasonOf = (e: unknown) => (e instanceof Error ? e.message : "not confirmed.");
export function Ec2KmsKeys({ onAuthorized }: { onAuthorized: () => void }) {
	const { address: owner, chainId } = useConnection(),
		{ mutateAsync: switchChain } = useSwitchChain(),
		{ data: wallet } = useWalletClient(),
		{ env } = useHyperliquid(),
		client = useQueryClient();
	const identity = useRef({ owner, env });
	identity.current = { owner, env };
	const alive = useRef(true),
		lock = useRef(false),
		session = useRef<Ec2Session | null>(null);
	const [name, setName] = useState("X1 KMS"),
		[days, setDays] = useState(30),
		[error, setError] = useState<string | null>(null),
		[message, setMessage] = useState<string | null>(null);
	const [pending, setPending] = useState<Pending | null>(null),
		[rename, setRename] = useState(""),
		[registering, setRegistering] = useState<Ec2Key | null>(null),
		[unfinished, setUnfinished] = useState<Unfinished | null>(null);
	useEffect(() => {
		alive.current = true;
		session.current = null;
		setError(null);
		setMessage(null);
		setPending(null);
		setRegistering(null);
		setUnfinished(null);
		return () => {
			alive.current = false;
		};
	}, [owner, env]);
	const enabled = !!owner && env === "Mainnet",
		queryKey = ["ec2-kms-keys", env, owner];
	const keys = useQuery({
		queryKey,
		queryFn: ({ signal }) => getEc2Keys(owner!, session.current, signal),
		enabled,
		retry: false,
		refetchInterval: 15000,
		refetchOnWindowFocus: true,
	});
	const approvals = useInfo(
		"extraAgents",
		{ user: owner ?? zeroAddress },
		{ enabled: !!owner, refetchOnWindowFocus: true },
	);
	const subaccounts = useInfo(
		"subAccounts",
		{ user: owner ?? zeroAddress },
		{ enabled: enabled && !!keys.data?.capabilities.register },
	);
	const ownSubaccounts = (data: typeof subaccounts.data) =>
		(data ?? []).filter((a) => a.master.toLowerCase() === owner?.toLowerCase());
	const approve = useExchange("approveAgent");
	const { canTrade } = useTradingAccess();
	const approved = (key: Ec2Key) =>
		approvals.data?.some(
			(a) => a.address.toLowerCase() === key.agent.toLowerCase() && agentApprovalCurrent(a.validUntil),
		);
	function currentKey({ id, agent }: Ec2Key) {
		const key = client.getQueryData<Ec2KeysStatus>(queryKey)?.agents.find((a) => a.id === id && a.agent === agent);
		if (!key) throw Error("Select a key belonging to this owner.");
		return key;
	}
	async function save(status: Ec2KeysStatus) {
		await client.cancelQueries({ queryKey });
		client.setQueryData(queryKey, status);
	}
	async function withDetails(key: Ec2Key, check: () => void) {
		if (!owner || !wallet) throw Error("Connect the owner wallet first.");
		const current = currentKey(key);
		if (current.kmsKeyArn) return current;
		setMessage(
			"Confirm in your owner wallet to read this key’s signer details. This lasts 15 minutes and changes nothing.",
		);
		const opened = await openEc2Session({ owner, assertOwner: check, sign: (args) => wallet.signTypedData(args) });
		session.current = opened.session;
		await save(opened.status);
		check();
		const unlocked = currentKey(key);
		if (!unlocked.kmsKeyArn) throw Error("The signer details of this key are not available.");
		return unlocked;
	}
	async function ensureArbitrum(check: () => void) {
		if (chainId === ARBITRUM_CHAIN_ID) return;
		setMessage("Switch your wallet to Arbitrum to sign. Nothing is sent on chain.");
		await switchChain({ chainId: ARBITRUM_CHAIN_ID });
		check();
	}
	async function changeRegistration(key: Ec2Key, action: RegistrationChange, check: () => void, values?: SignedValues) {
		if (!owner || !wallet) throw Error("Connect the owner wallet first.");
		const stored = hasDetails(key.registration) ? key.registration : null;
		const signed =
			values ?? (stored && { binding: stored, limits: action === "register" ? limitsOf(stored) : NO_LIMITS });
		if (!signed) throw Error("This key is not registered with the signer.");
		const { binding, limits } = signed;
		if (action === "register" || action === "enable") {
			const current = await approvals.refetch();
			check();
			if (
				current.error ||
				!current.data?.some(
					(a) => a.address.toLowerCase() === key.agent.toLowerCase() && agentApprovalCurrent(a.validUntil),
				)
			)
				throw Error("Authorize this key on Hyperliquid first.");
			if (binding.vault) {
				const accounts = await subaccounts.refetch();
				check();
				if (
					accounts.error ||
					!ownSubaccounts(accounts.data).some((a) => a.subAccountUser.toLowerCase() === binding.vault?.toLowerCase())
				)
					throw Error("The trading account is not one of your subaccounts.");
			}
		}
		await ensureArbitrum(check);
		setMessage(REGISTRATION_PROMPT[action]);
		const status = await registerEc2Key({
			action,
			owner,
			key,
			binding,
			limits,
			assertOwner: check,
			sign: (args) => wallet.signTypedData(args),
		});
		check();
		await save(status);
	}
	async function changeKms(key: Ec2Key, op: Ec2ManageOp, check: () => void) {
		if (!owner || !wallet) throw Error("Connect the owner wallet first.");
		setMessage(`Confirm “${OP_TITLE[op]}” in your owner wallet.`);
		const status = await manageEc2Key({
			op,
			owner,
			id: key.id,
			...(op === "rename" ? { name: rename.trim() } : {}),
			assertOwner: check,
			sign: (args) => wallet.signTypedData(args),
		});
		check();
		await save(status);
	}
	async function stopKey(key: Ec2Key, op: Unfinished["op"], check: () => void) {
		const current = await withDetails(key, check);
		try {
			await changeRegistration(current, "disable", check);
		} catch (e) {
			check();
			throw Error(`Signing was not disabled: ${reasonOf(e)} The KMS key was not changed.`);
		}
		setUnfinished({ op, id: key.id });
		try {
			await changeKms(key, op, check);
		} catch (e) {
			check();
			throw Error(
				`${REGISTRATION_DONE.disable} The KMS key was not changed: ${reasonOf(e)} Use “${FINISH_LABEL[op]}” to try again.`,
			);
		}
	}
	const mutation = useMutation({
		retry: false,
		mutationFn: async (change: Change) => {
			const { action } = change;
			if (lock.current) throw Error("Another key action is pending.");
			lock.current = true;
			const startOwner = owner,
				startEnv = env;
			const check = () => {
				if (!alive.current || identity.current.owner !== startOwner || identity.current.env !== startEnv)
					throw Error("Wallet or network changed. Start again with the intended owner.");
			};
			try {
				check();
				if (!enabled || !owner || !wallet || keys.isError || !keys.data)
					throw Error("Connect the owner wallet and EC2 key service first.");
				setError(null);
				if (action === "create") {
					if (!keys.data.canCreate) throw Error("Key quota reached or a previous request needs reconciliation.");
					setMessage(
						"Confirm key creation in your owner wallet. This creates a billable KMS key; it does not authorize trading.",
					);
					const status = await createEc2Key({
						owner,
						name: name.trim(),
						days,
						assertOwner: check,
						sign: (args) => wallet.signTypedData(args),
					});
					check();
					await save(status);
					setMessage("KMS key created on EC2. Authorize its public address on Hyperliquid below.");
				} else if (action === "details") {
					setRegistering(await withDetails(change.key, check));
					setMessage(null);
				} else if (action === "read") {
					currentKey(change.key);
					await ensureArbitrum(check);
					setMessage("Confirm in your owner wallet to read this key’s live signer state. This changes nothing.");
					const status = await readEc2Registration({
						owner,
						id: change.key.id,
						assertOwner: check,
						sign: (args) => wallet.signTypedData(args),
					});
					check();
					await save(status);
					setMessage(`Signer state refreshed: ${registrationLabel(currentKey(change.key))}.`);
				} else if (action === "register") {
					const key = await withDetails(change.key, check);
					await changeRegistration(key, change.change, check, change.values);
					setRegistering(null);
					setUnfinished(null);
					setMessage(REGISTRATION_DONE[change.change]);
				} else if (action === "manage") {
					const { op } = change;
					let key = currentKey(change.key);
					const signer = signerChange(op, key);
					if (signer === "disable" && (op === "disable" || op === "delete")) await stopKey(key, op, check);
					else {
						if (signer) key = await withDetails(key, check);
						await changeKms(key, op, check);
					}
					setPending(null);
					if (op !== "rename") setUnfinished(null);
					setMessage(signer === "disable" ? `${OP_DONE[op]} ${REGISTRATION_DONE.disable}` : OP_DONE[op]);
					if (signer === "enable") {
						try {
							await changeRegistration(key, "enable", check);
						} catch (e) {
							check();
							throw Error(
								`${OP_DONE[op]} The signer registration was not updated: ${reasonOf(e)} Use “${STEP_LABEL.enable}” to try again.`,
							);
						}
						setMessage(`${OP_DONE[op]} ${REGISTRATION_DONE.enable}`);
					}
				} else {
					const { key } = change;
					if (
						!keys.data.agents.some((a) => a.id === key.id && a.agent === key.agent) ||
						!agentApprovalCurrent(key.validUntil)
					)
						throw Error("Select a current key belonging to this owner.");
					if (key.state === "disabled" || key.state === "pending_deletion")
						throw Error("Enable this KMS key before authorizing it.");
					const current = await approvals.refetch();
					check();
					if (current.error || !current.data) throw Error("Could not verify existing Hyperliquid authorizations.");
					const approvalName = ec2AgentName(key),
						base = approvalName.split(" valid_until ")[0];
					if (
						current.data.some(
							(a) => a.name.split(" valid_until ")[0] === base && a.address.toLowerCase() !== key.agent.toLowerCase(),
						)
					)
						throw Error("An existing agent uses this approval name. No replacement was submitted.");
					setMessage("Confirm API wallet authorization in your owner wallet.");
					await approve.mutateAsync({ agentAddress: key.agent, agentName: approvalName });
					check();
					const result = await approvals.refetch();
					check();
					if (
						result.error ||
						!result.data?.some(
							(a) => a.address.toLowerCase() === key.agent.toLowerCase() && agentApprovalCurrent(a.validUntil),
						)
					)
						throw Error("Authorization submitted but not verified. Refresh before retrying.");
					onAuthorized();
					setMessage("KMS API wallet authorization verified. No bot or remote trade signing was enabled.");
				}
			} catch (e) {
				if (alive.current && identity.current.owner === startOwner && identity.current.env === startEnv) {
					setMessage(null);
					setError(e instanceof Error ? e.message : "Key action could not be confirmed.");
					if (action !== "create" && action !== "approve") void keys.refetch();
				}
				throw e;
			} finally {
				lock.current = false;
			}
		},
	});
	const busy = mutation.isPending,
		ready = enabled && keys.isSuccess && !keys.isError,
		manage = ready && !!keys.data?.capabilities.manage && !!wallet;
	const ask = (op: Ec2ManageOp, key: Ec2Key) => {
		setError(null);
		setMessage(null);
		setRename(key.name);
		setPending({ op, key });
	};
	const openRegistration = (key: Ec2Key) => {
		setError(null);
		setMessage(null);
		if (key.kmsKeyArn) return setRegistering(key);
		mutation.mutate({ action: "details", key });
	};
	const register = (key: Ec2Key, step: RegistrationStep) => {
		if (step === "register") return openRegistration(key);
		setError(null);
		setMessage(null);
		mutation.mutate({ action: "register", key, change: step === "retry-register" ? "register" : step });
	};
	const stateLabel = (key: Ec2Key) =>
		key.state === "pending_deletion"
			? `Deletion scheduled${key.deletionDate ? ` · ${new Date(key.deletionDate).toLocaleDateString()}` : ""}`
			: key.state === "disabled"
				? "Disabled"
				: approved(key)
					? "Authorized on Hyperliquid"
					: "Awaiting owner approval";
	const stateTone = (key: Ec2Key) =>
		key.state === "pending_deletion"
			? "text-error"
			: key.state === "disabled"
				? "text-fg-muted"
				: approved(key)
					? "text-success"
					: "text-warning";
	return (
		<section aria-label="EC2 KMS keys" className={apiCard}>
			<div className="flex flex-wrap items-center justify-between gap-3">
				<h2 className="inline-flex items-center gap-2 text-sm font-medium">
					<CloudIcon className="size-4" />
					AWS KMS keys
				</h2>
				<div className="flex items-center gap-3">
					<span className={`text-xs ${ready ? "text-success" : "text-fg-muted"}`}>
						{!owner
							? "Connect owner wallet"
							: env !== "Mainnet"
								? "Mainnet required"
								: keys.isFetching && !keys.data
									? "Connecting to EC2…"
									: ready
										? "EC2 connected · us-east-2"
										: EC2_UNAVAILABLE}
					</span>
					<button
						type="button"
						disabled={!enabled || keys.isFetching || busy}
						onClick={() => void keys.refetch()}
						className={apiTextAction}
					>
						Refresh KMS
					</button>
				</div>
			</div>
			<p className="text-xs text-fg-muted">
				Create a non-exportable key through our EC2 service. The private key stays in AWS KMS; no download or deposit is
				needed. Creating a key is billable.
			</p>
			<div className="grid items-end gap-3 sm:grid-cols-[minmax(140px,1fr)_auto_auto]">
				<label className={apiLabel}>
					<span>Key name</span>
					<input
						aria-label="KMS key name"
						value={name}
						maxLength={16}
						disabled={busy}
						onChange={(e) => setName(e.target.value)}
						className={apiField}
					/>
				</label>
				<div className={apiLabel}>
					<span>Approval duration</span>
					<ApiSelect
						aria-label="KMS approval duration"
						value={days}
						disabled={busy}
						onChange={(e) => setDays(Number(e.target.value))}
					>
						{[7, 30, 90].map((d) => (
							<option key={d} value={d}>
								{d} days
							</option>
						))}
					</ApiSelect>
				</div>
				<button
					type="button"
					disabled={
						!canTrade || !ready || !keys.data?.canCreate || !wallet || busy || !/^[-\w ]{1,16}$/.test(name.trim())
					}
					onClick={() => mutation.mutate({ action: "create" })}
					className={apiPrimaryButton}
				>
					{busy ? "Confirming…" : "Create KMS key"}
				</button>
			</div>
			{!ready && enabled && keys.isError && (
				<output className="block text-xs text-warning">
					{EC2_UNAVAILABLE} Creation and changes stay disabled until it responds. Keys already authorized on Hyperliquid
					keep working.
				</output>
			)}
			{!!keys.data?.pending && (
				<output className="block text-xs text-warning">
					{keys.data.pending} creation request(s) require recovery. Refresh before retrying the same name and duration;
					do not create replacements.
				</output>
			)}
			{!pending && !registering && message && <output className={apiMessage}>{message}</output>}
			{!pending && !registering && error && (
				<p role="alert" className={apiError}>
					{error}
				</p>
			)}
			{ready && !!keys.data?.agents.length && (
				<div className="divide-y divide-stroke-faint border-t border-stroke-faint">
					{keys.data.agents.map((key) => {
						const usable = key.state !== "disabled" && key.state !== "pending_deletion";
						const step = registrationStep(key),
							warning = registrationWarning(key),
							finish = unfinished?.id === key.id && usable && !signerChange(unfinished.op, key) ? unfinished.op : null;
						return (
							<div
								key={key.id}
								data-kms-key={key.id}
								className="flex flex-wrap items-center justify-between gap-3 py-3"
							>
								<div className="min-w-0 space-y-1">
									<div className="flex items-center gap-2 text-xs">
										<strong>{key.name}</strong>
										<span data-kms-state={key.state} className={stateTone(key)}>
											{stateLabel(key)}
										</span>
									</div>
									<KmsAddress agent={key.agent} />
									<p className="text-2xs text-fg-muted">
										Approval name: {ec2AgentName(key).split(" valid_until ")[0]} · Expires{" "}
										{new Date(key.validUntil).toLocaleString()}
									</p>
									{key.registration !== undefined && (
										<p
											data-kms-registration
											className={step === "disable" ? "text-xs font-medium text-warning" : "text-2xs text-fg-muted"}
										>
											Signer: {registrationLabel(key)}
											{finish && " — KMS key still enabled"}
										</p>
									)}
									{warning && <p className="text-xs text-warning">{warning}</p>}
								</div>
								<div className="flex flex-wrap items-center gap-1.5">
									<button
										type="button"
										disabled={
											!canTrade ||
											busy ||
											!wallet ||
											!usable ||
											approved(key) ||
											approvals.isError ||
											!agentApprovalCurrent(key.validUntil)
										}
										onClick={() => mutation.mutate({ action: "approve", key })}
										className={apiControlButton}
									>
										{approved(key) ? "Authorized" : "Authorize on Hyperliquid"}
									</button>
									{finish && (
										<button
											type="button"
											disabled={busy || !manage}
											onClick={() => ask(finish, key)}
											className={cn(apiControlButton, apiWarningButton)}
										>
											{FINISH_LABEL[finish]}
										</button>
									)}
									{step && (
										<button
											type="button"
											disabled={busy || !wallet || (step !== "disable" && (!canTrade || !approved(key)))}
											onClick={() => register(key, step)}
											className={cn(apiControlButton, step === "disable" && apiWarningButton)}
										>
											{STEP_LABEL[step]}
										</button>
									)}
									{key.registration?.registered && key.state !== "pending_deletion" && (
										<button
											type="button"
											aria-label={`Signer limits for KMS key ${key.name}`}
											disabled={busy || !wallet}
											onClick={() => openRegistration(key)}
											className={apiControlButton}
										>
											Limits
										</button>
									)}
									{key.registration !== undefined && (
										<button
											type="button"
											aria-label={`Refresh signer state of KMS key ${key.name}`}
											disabled={busy || !wallet}
											onClick={() => {
												setError(null);
												setMessage(null);
												mutation.mutate({ action: "read", key });
											}}
											className={apiControlButton}
										>
											Refresh signer
										</button>
									)}
									<button
										type="button"
										aria-label={`Rename KMS key ${key.name}`}
										disabled={busy || !manage}
										onClick={() => ask("rename", key)}
										className={apiControlButton}
									>
										Rename
									</button>
									{key.state === "disabled" ? (
										<button
											type="button"
											aria-label={`Enable KMS key ${key.name}`}
											disabled={!canTrade || busy || !manage}
											onClick={() => ask("enable", key)}
											className={apiControlButton}
										>
											Enable
										</button>
									) : (
										key.state !== "pending_deletion" && (
											<button
												type="button"
												aria-label={`Disable KMS key ${key.name}`}
												disabled={busy || !manage}
												onClick={() => ask("disable", key)}
												className={apiControlButton}
											>
												Disable
											</button>
										)
									)}
									{key.state === "pending_deletion" ? (
										<button
											type="button"
											aria-label={`Cancel deletion of KMS key ${key.name}`}
											disabled={busy || !manage}
											onClick={() => ask("cancel-delete", key)}
											className={apiControlButton}
										>
											Cancel deletion
										</button>
									) : (
										<button
											type="button"
											aria-label={`Delete KMS key ${key.name}`}
											disabled={busy || !manage}
											onClick={() => ask("delete", key)}
											className={cn(apiControlButton, "text-error")}
										>
											Delete
										</button>
									)}
								</div>
							</div>
						);
					})}
				</div>
			)}
			<p className="text-2xs text-fg-muted">
				{keys.data?.capabilities.register
					? "The signer trades only with keys you register and enable, within the limits you sign. "
					: "This connection creates, authorizes and manages keys only. It does not register a bot or enable remote trade signing. "}
				Removing an API wallet below revokes Hyperliquid access; deleting a KMS key here does not remove its Hyperliquid
				approval.
			</p>
			{pending && (
				<Modal
					open
					onOpenChange={(open) => {
						if (!open && !busy) setPending(null);
					}}
				>
					<ModalPopup size="sm">
						<ModalHeader>
							<ModalTitle>
								{OP_TITLE[pending.op]} {pending.key.name}?
							</ModalTitle>
						</ModalHeader>
						<ModalContent className="space-y-3">
							<p className="break-all font-mono text-xs text-fg-muted">{pending.key.agent}</p>
							{pending.op === "rename" && (
								<label className={apiLabel}>
									<span>New name</span>
									<input
										aria-label="New KMS key name"
										value={rename}
										maxLength={16}
										disabled={busy}
										onChange={(e) => setRename(e.target.value)}
										className={apiField}
									/>
								</label>
							)}
							{pending.op === "rename" && (
								<p className="text-xs">
									Changes the display name only. The key and its Hyperliquid approval name stay the same.
								</p>
							)}
							{pending.op === "disable" && (
								<p className="text-sm">
									The key cannot sign while disabled. Its Hyperliquid approval stays in place; you can enable it again.
								</p>
							)}
							{pending.op === "enable" && <p className="text-sm">The key can sign again wherever it is authorized.</p>}
							{pending.op === "delete" && (
								<>
									<p className="text-sm">
										Schedules permanent deletion of this AWS KMS key in 30 days. Until then you can cancel. After
										deletion the key and its address can never sign again.
									</p>
									<p className="rounded-8 bg-warning-soft p-3 text-xs text-warning">
										Also remove this key’s Hyperliquid API wallet in the list below. Deleting the KMS key does not
										revoke the approval on Hyperliquid.
									</p>
								</>
							)}
							{pending.op === "cancel-delete" && (
								<p className="text-sm">Keeps the key. It stays disabled until you enable it.</p>
							)}
							<p className="text-xs text-fg-muted">
								{confirmationText(pending.op, keys.data?.agents.find((a) => a.id === pending.key.id) ?? pending.key)}
							</p>
							{message && <output className={apiMessage}>{message}</output>}
							{error && (
								<p role="alert" className={apiError}>
									{error}
								</p>
							)}
						</ModalContent>
						<ModalFooter>
							<button
								type="button"
								disabled={busy}
								onClick={() => setPending(null)}
								className="h-9 px-4 text-sm text-fg-muted transition-colors hover:text-fg"
							>
								Cancel
							</button>
							<button
								type="button"
								disabled={
									busy ||
									(!canTrade && pending.op === "enable") ||
									(pending.op === "rename" &&
										(!/^[-\w ]{1,16}$/.test(rename.trim()) || rename.trim() === pending.key.name))
								}
								onClick={() => mutation.mutate({ action: "manage", key: pending.key, op: pending.op })}
								className={pending.op === "delete" || pending.op === "disable" ? apiDangerButton : apiPrimaryButton}
							>
								{busy ? "Confirm in wallet…" : `Confirm ${OP_TITLE[pending.op].toLowerCase()}`}
							</button>
						</ModalFooter>
					</ModalPopup>
				</Modal>
			)}
			{registering && owner && (
				<KmsRegistrationModal
					kmsKey={registering}
					owner={owner}
					subaccounts={ownSubaccounts(subaccounts.data)}
					busy={busy}
					message={message}
					error={error}
					onClose={() => setRegistering(null)}
					onSubmit={(binding, limits) =>
						mutation.mutate({
							action: "register",
							key: registering,
							change: registering.registration?.registered ? "update" : "register",
							values: { binding, limits },
						})
					}
				/>
			)}
		</section>
	);
}
function KmsAddress({ agent }: { agent: Address }) {
	const { copy, copied } = useCopyToClipboard(1800);
	return (
		<div className="flex min-w-0 items-center gap-2 text-xs">
			<span className="break-all select-all font-mono">{agent}</span>
			<button
				type="button"
				aria-label={`Copy KMS address ${agent}`}
				className="shrink-0 text-fg-muted transition-colors hover:text-fg"
				onClick={() => void copy(agent)}
			>
				{copied ? <CheckIcon className="size-3.5 text-success" /> : <CopyIcon className="size-3.5" />}
			</button>
		</div>
	);
}
