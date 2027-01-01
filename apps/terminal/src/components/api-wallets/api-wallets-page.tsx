import { Button } from "@hypeterminal/ui";
import { ArrowUpRightIcon, CheckIcon, CopyIcon, InfoIcon } from "@phosphor-icons/react";
import { useEffect, useRef, useState } from "react";
import { type Address, type Hex, zeroAddress } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { useConnection, useWalletClient } from "wagmi";
import { AutoTraderPanel } from "@/components/auto-trader/auto-trader-panel";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { BUILDER_CONFIGURED, DEFAULT_BUILDER_CONFIG } from "@/config/hyperliquid";
import { useCopyToClipboard } from "@/hooks/ui/use-copy-to-clipboard";
import { useTradingAccess } from "@/hooks/use-trading-access";
import { useTradingAccount } from "@/hooks/use-trading-account";
import { cn } from "@/lib/cn";
import { readAgentFromStorage, removeAgentFromStorage, useExchange, useHyperliquid, useInfo } from "@/lib/hyperliquid";
import { apiWalletBaseName, apiWalletEnv, apiWalletName, validateApiWalletAddress } from "@/lib/trade/api-wallets";
import { ApiKeyExport } from "./api-key-export";
import { ApiKeysView } from "./api-keys-view";
import { ApiSelect } from "./api-select";
import {
	apiCard,
	apiCardTitle,
	apiError,
	apiField,
	apiHeaderLink,
	apiLabel,
	apiMessage,
	apiNote,
	apiPage,
} from "./api-styles";
import { AutoTraderControls } from "./auto-trader-controls";
import { Ec2KmsKeys } from "./ec2-kms-keys";
import { SubaccountsSection } from "./subaccounts-section";

const builderAddress = DEFAULT_BUILDER_CONFIG?.b ?? zeroAddress;
const builderFee = DEFAULT_BUILDER_CONFIG?.f ?? 50;
const builderFeeRate = `${Number(builderFee) / 1000}%`;
const SCRIPT_EXAMPLE = `node --env-file=.env.agent apps/terminal/scripts/x1-agent.mjs status
node --env-file=.env.agent apps/terminal/scripts/x1-agent.mjs order --file examples/api-order.json
# Add --execute to submit the order`;
export function ApiWalletsPage({ managementOnly = false }: { managementOnly?: boolean }) {
	const { address: tradingAddress } = useTradingAccount();
	const { address } = useConnection();
	const { data: wallet } = useWalletClient();
	const { env } = useHyperliquid();
	const ownerRef = useRef(address);
	ownerRef.current = address;
	const envRef = useRef(env);
	envRef.current = env;
	const agents = useInfo(
		"extraAgents",
		{ user: address ?? zeroAddress },
		{ enabled: !!address, refetchOnWindowFocus: true },
	);
	const fee = useInfo(
		"maxBuilderFee",
		{ user: address ?? zeroAddress, builder: builderAddress },
		{ enabled: !!address && BUILDER_CONFIGURED, refetchOnWindowFocus: true },
	);
	const approve = useExchange("approveAgent"),
		approveFee = useExchange("approveBuilderFee");
	const { canTrade } = useTradingAccess();
	const [name, setName] = useState("X1 Bot"),
		[agent, setAgent] = useState(""),
		[days, setDays] = useState(30);
	const [secret, setSecret] = useState<Hex | null>(null),
		[saved, setSaved] = useState(false),
		[exportTarget, setExportTarget] = useState<Address | null>(null);
	const [error, setError] = useState<string | null>(null),
		[message, setMessage] = useState<string | null>(null),
		[pendingRemove, setPendingRemove] = useState<string | null>(null);
	const [feeMessage, setFeeMessage] = useState<string | null>(null),
		[feeError, setFeeError] = useState<string | null>(null);
	const [removeFeedback, setRemoveFeedback] = useState<{ address: string; error?: string; message?: string } | null>(
		null,
	);
	const [busy, setBusy] = useState(false);
	const lock = useRef(false);
	useEffect(() => {
		setSecret(null);
		setAgent("");
		setSaved(false);
		setExportTarget(null);
		setError(null);
		setMessage(null);
		setPendingRemove(null);
		setRemoveFeedback(null);
		setFeeMessage(null);
		setFeeError(null);
	}, [address, env]);
	function generate() {
		const key = generatePrivateKey();
		setSecret(key);
		setAgent(privateKeyToAccount(key).address);
		setSaved(false);
		setExportTarget(null);
		setError(null);
	}
	function download() {
		if (!secret || !address) return;
		const blob = new Blob([apiWalletEnv(address, secret, env)], { type: "text/plain" });
		const url = URL.createObjectURL(blob);
		const link = document.createElement("a");
		link.href = url;
		link.download = ".env.agent";
		document.body.append(link);
		link.click();
		link.remove();
		setTimeout(() => URL.revokeObjectURL(url), 1000);
		setSaved(true);
	}
	function localKey(target: string) {
		if (!address || ownerRef.current !== address || envRef.current !== env)
			throw new Error("Connected account changed.");
		if (secret && agent.toLowerCase() === target.toLowerCase()) return secret;
		const stored = readAgentFromStorage(env, address);
		if (stored?.publicKey.toLowerCase() === target.toLowerCase()) return stored.privateKey;
		throw new Error("This key is not stored on this device. Use your original backup or generate a new API wallet.");
	}
	function hasLocalKey(target: string) {
		try {
			localKey(target);
			return true;
		} catch {
			return false;
		}
	}
	async function updateFeeApproval(sign: boolean) {
		if (lock.current || !address) return;
		lock.current = true;
		setBusy(true);
		setFeeError(null);
		setFeeMessage(null);
		const owner = address,
			startEnv = env;
		const check = () => {
			if (ownerRef.current !== owner || envRef.current !== startEnv)
				throw new Error("Wallet or network changed. Start again with the intended account.");
		};
		try {
			if (!BUILDER_CONFIGURED) throw new Error("The terminal builder address is not configured.");
			if (sign) {
				if (!wallet)
					throw new Error(
						"Unlock and connect the account owner's wallet to approve the fee. An API wallet cannot approve it.",
					);
				setFeeMessage(`Confirm the ${builderFeeRate} builder fee approval in your wallet.`);
				await approveFee.mutateAsync({ builder: builderAddress, maxFeeRate: builderFeeRate });
				check();
			}
			const result = await fee.refetch();
			check();
			if (result.error || result.data === undefined)
				throw new Error(
					sign
						? "Approval submitted, but its on-chain status could not be verified. Refresh status before retrying your bot."
						: "Could not check the on-chain fee approval. Retry refresh.",
				);
			if (result.data >= Number(builderFee))
				setFeeMessage(`Verified: this account has approved the ${builderFeeRate} X1 builder fee on ${env}.`);
			else
				setFeeMessage(
					sign
						? "Approval submitted but not yet reflected on-chain. Refresh status before retrying your bot."
						: "The current approval is below the required fee. Approve the fee with the account owner's wallet.",
				);
		} catch (e) {
			if (ownerRef.current === owner && envRef.current === startEnv) {
				setFeeMessage(null);
				setFeeError(e instanceof Error ? e.message : "Could not approve the fee.");
			}
		} finally {
			lock.current = false;
			setBusy(false);
		}
	}
	async function authorize(remove?: { name: string; address: string }) {
		if (lock.current || !address) return;
		lock.current = true;
		setBusy(true);
		setError(null);
		setMessage(null);
		const owner = address,
			startEnv = env;
		const check = () => {
			if (ownerRef.current !== owner || envRef.current !== startEnv)
				throw new Error("Wallet or network changed. Please start again.");
		};
		try {
			if (!wallet) throw new Error("Unlock and connect your owner wallet to manage API wallets.");
			if (remove) {
				setRemoveFeedback({ address: remove.address, message: "Confirm API wallet removal in your owner wallet…" });
				await approve.mutateAsync({ agentAddress: zeroAddress, agentName: apiWalletBaseName(remove.name) || null });
				check();
				const verified = await agents.refetch();
				check();
				if (verified.isError || !verified.data)
					throw new Error("Removal submitted, but its status could not be verified. Refresh wallets before retrying.");
				if (verified.data.some((row) => row.address.toLowerCase() === remove.address.toLowerCase()))
					throw new Error("Removal submitted, but this API wallet is still listed. Refresh wallets before retrying.");
				if (readAgentFromStorage(env, owner)?.publicKey.toLowerCase() === remove.address.toLowerCase())
					removeAgentFromStorage(env, owner);
				setPendingRemove(null);
				setRemoveFeedback(null);
				setMessage("API wallet removed.");
			} else {
				if (!managementOnly && !BUILDER_CONFIGURED) throw new Error("The terminal builder address is not configured.");
				if (secret && !saved) throw new Error("Save your generated API key before authorizing.");
				const publicKey = validateApiWalletAddress(agent.trim(), owner),
					agentName = apiWalletName(name, days);
				const current = await agents.refetch();
				check();
				if (!current.data) throw new Error("Could not check existing API wallets. Refresh and retry.");
				if (
					current.data.some(
						(row) => apiWalletBaseName(row.name).toLowerCase() === apiWalletBaseName(agentName).toLowerCase(),
					)
				)
					throw new Error("That name is already authorized. Choose a new name or remove the old API wallet first.");
				if (current.data.some((row) => row.address.toLowerCase() === publicKey.toLowerCase()))
					throw new Error("That API wallet address is already authorized. Generate a new key for a new authorization.");
				if (!managementOnly) {
					const fees = await fee.refetch();
					check();
					if (fees.data === undefined) throw new Error("Could not check fee approval. Refresh and retry.");
					if (fees.data < Number(builderFee)) {
						setMessage("Confirm the 0.05% builder fee in your wallet.");
						await approveFee.mutateAsync({ builder: builderAddress, maxFeeRate: builderFeeRate });
						check();
					}
				}
				setMessage("Confirm API wallet authorization in your wallet.");
				await approve.mutateAsync({ agentAddress: publicKey, agentName });
				check();
				setMessage("API wallet authorized. Use its key with the local trading script.");
			}
			await agents.refetch();
			await fee.refetch();
		} catch (e) {
			if (ownerRef.current === owner && envRef.current === startEnv) {
				setMessage(null);
				if (remove)
					setRemoveFeedback({ address: remove.address, error: e instanceof Error ? e.message : "Removal failed." });
				else setError(e instanceof Error ? e.message : "Authorization failed.");
			}
		} finally {
			lock.current = false;
			setBusy(false);
		}
	}
	const backup = secret && (
		<div className="flex flex-col gap-3 rounded-8 bg-control p-3">
			<p className="text-xs leading-relaxed text-warning">
				Save this trading key before leaving. Anyone with it can trade this account and cause losses. It cannot be
				recovered from the terminal.
			</p>
			<input
				aria-label="Generated API private key"
				type="password"
				value={secret}
				readOnly
				autoComplete="off"
				className={cn(apiField, "bg-background font-mono")}
			/>
			<div className="flex flex-wrap items-center gap-2">
				<Button size="sm" onClick={download}>
					Save .env.agent
				</Button>
				<Button variant="ghost" intent="neutral" size="sm" onClick={() => setExportTarget(agent as Address)}>
					Export private key
				</Button>
			</div>
		</div>
	);
	if (managementOnly)
		return (
			<>
				<ApiKeysView
					owner={address}
					network={env}
					agents={agents.data}
					loading={agents.isLoading}
					failed={agents.isError}
					name={name}
					agent={agent}
					days={days}
					busy={busy}
					canTrade={canTrade}
					canAuthorize={canTrade && !busy && !!address && !!agent && (!secret || saved)}
					onName={setName}
					onAgent={(value) => {
						setAgent(value);
						setSecret(null);
						setSaved(false);
					}}
					onDays={setDays}
					onGenerate={generate}
					onAuthorize={() => void authorize()}
					onRefresh={() => void agents.refetch()}
					onRemove={(row) => void authorize({ name: row.name, address: row.address })}
					onRequestRemove={(value) => {
						setPendingRemove(value);
						setRemoveFeedback(null);
					}}
					pendingRemove={pendingRemove}
					feedback={removeFeedback}
					error={error}
					message={message}
					backup={backup}
					remoteKeys={<Ec2KmsKeys key={`${address}:${env}`} onAuthorized={() => void agents.refetch()} />}
				/>
				{exportTarget && address && (
					<ApiKeyExport
						key={`${address}:${env}:${exportTarget}`}
						owner={address}
						agent={exportTarget}
						network={env}
						resolveKey={() => localKey(exportTarget)}
						onClose={() => setExportTarget(null)}
						onSaved={() => {
							if (exportTarget.toLowerCase() === agent.toLowerCase()) setSaved(true);
						}}
					/>
				)}
			</>
		);
	const feeApproved = fee.data !== undefined && fee.data >= Number(builderFee);
	const canSignFee = !busy && !!address && BUILDER_CONFIGURED;
	return (
		<main className={apiPage}>
			<header className="flex flex-wrap items-end justify-between gap-3 pb-3">
				<div className="min-w-0">
					<h1 className="text-lg font-semibold">API</h1>
					<p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-fg-muted">
						<span>{env}</span>
						<span className={cn("break-all", address && "font-mono")}>{address ?? "Connect your wallet"}</span>
					</p>
				</div>
				<div className="flex items-center gap-1">
					<Popover>
						<PopoverTrigger className={apiHeaderLink}>
							<InfoIcon className="size-4" />
							How it works
						</PopoverTrigger>
						<PopoverContent align="end" className="w-80 p-4 text-xs leading-relaxed text-fg-secondary">
							API wallets can trade on behalf of your account without withdrawal permissions. Use your account address
							for balance, position and order queries.
						</PopoverContent>
					</Popover>
					<a href="/api_keys" className={apiHeaderLink}>
						Manage API keys
						<ArrowUpRightIcon className="size-3.5" />
					</a>
				</div>
			</header>
			<div className="grid items-start gap-2 lg:grid-cols-[minmax(0,1fr)_380px]">
				<div className="flex min-w-0 flex-col gap-2 lg:order-2">
					{/* biome-ignore lint/correctness/useUniqueElementIds: stable URL hash anchor; useId would break the fragment */}
					<section id="builder-fee-approval" aria-label="Builder fee approval" className={cn(apiCard, "scroll-mt-20")}>
						<div className="flex flex-wrap items-center justify-between gap-2">
							<h2 className={apiCardTitle}>X1 trading fee, {builderFeeRate}</h2>
							<output className={cn("text-xs", feeApproved ? "text-success" : "text-fg-muted")}>
								{feeStatus(!!address, fee.isError, fee.data)}
							</output>
						</div>
						<p className={apiNote}>
							Approve with the account owner's wallet. This is separate from API wallet authorization.
						</p>
						<dl className="flex flex-col gap-2 text-xs">
							<FeeRow label="Account" value={`${address ?? "—"}, ${env}`} mono />
							<FeeRow label="Builder" value={builderAddress} mono />
							<FeeRow
								label="Current approved cap"
								value={fee.data !== undefined && !fee.isError ? `${Number(fee.data) / 1000}%` : "—"}
							/>
						</dl>
						<div className="flex flex-wrap items-center gap-2">
							<Button size="sm" disabled={!canTrade || !canSignFee} onClick={() => void updateFeeApproval(true)}>
								{feeApproved ? `Reapprove ${builderFeeRate} fee` : `Approve ${builderFeeRate} fee`}
							</Button>
							<Button
								variant="ghost"
								intent="neutral"
								size="sm"
								disabled={!canSignFee}
								onClick={() => void updateFeeApproval(false)}
							>
								Refresh fee status
							</Button>
						</div>
						{feeMessage && <output className={apiMessage}>{feeMessage}</output>}
						{feeError && (
							<p role="alert" className={apiError}>
								{feeError}
							</p>
						)}
					</section>
					<section aria-label="Authorize API wallet" className={apiCard}>
						<h2 className={apiCardTitle}>New API wallet</h2>
						<label className={apiLabel}>
							API wallet name
							<input
								aria-label="API wallet name"
								maxLength={16}
								value={name}
								disabled={busy}
								onChange={(e) => setName(e.target.value)}
								className={apiField}
							/>
						</label>
						<div className={apiLabel}>
							<div className="flex items-center justify-between gap-2">
								<span>API wallet address</span>
								<button
									type="button"
									disabled={busy || !address}
									onClick={generate}
									className="text-xs text-fg transition-colors hover:text-fg-secondary disabled:cursor-not-allowed disabled:text-fg-disabled"
								>
									Generate
								</button>
							</div>
							<input
								aria-label="API wallet address"
								value={agent}
								disabled={busy}
								placeholder="0x…"
								onChange={(e) => {
									setAgent(e.target.value);
									setSecret(null);
									setSaved(false);
								}}
								className={cn(apiField, "font-mono")}
							/>
						</div>
						<div className={apiLabel}>
							Expires in
							<ApiSelect
								aria-label="API wallet expiry"
								value={days}
								disabled={busy}
								onChange={(e) => setDays(Number(e.target.value))}
							>
								{[7, 30, 90, 180].map((value) => (
									<option key={value} value={value}>
										{value} days
									</option>
								))}
							</ApiSelect>
						</div>
						{backup}
						<Button
							size="md"
							className="w-full"
							disabled={!canTrade || busy || !address || !agent || !BUILDER_CONFIGURED || (!!secret && !saved)}
							onClick={() => void authorize()}
						>
							{busy ? "Confirm in wallet…" : "Authorize API Wallet"}
						</Button>
						{error && (
							<p role="alert" className={apiError}>
								{error}
							</p>
						)}
						{message && <output className={apiMessage}>{message}</output>}
						<p className={apiNote}>
							<strong className="font-medium text-fg-secondary">Do not send funds to API wallet addresses.</strong> Fund
							the intended Hyperliquid trading account instead. API wallets only sign trades using the selected main
							account or subaccount’s balance; the signing key needs no separate deposit.
						</p>
						<p className={apiNote}>
							Orders sent through the X1 script include a 0.05% builder fee, in addition to exchange fees. Authorization
							requires your connected wallet.
						</p>
					</section>
				</div>
				<div className="flex min-w-0 flex-col gap-2 lg:order-1">
					{/* biome-ignore lint/correctness/useUniqueElementIds: stable URL hash anchor for /API#api-wallets links */}
					<section id="api-wallets" aria-label="API wallets" className="flex scroll-mt-20 flex-col gap-2">
						<div className={apiCard}>
							<div className="flex flex-wrap items-center justify-between gap-3">
								<div className="flex items-center gap-2">
									<h2 className={apiCardTitle}>API wallets</h2>
									<span className="text-xs tabular-nums text-fg-muted">{agents.data?.length ?? 0}</span>
								</div>
								<Button
									variant="ghost"
									intent="neutral"
									size="xs"
									disabled={busy || !address}
									onClick={() => void agents.refetch()}
								>
									Refresh wallets
								</Button>
							</div>
							<p className={apiNote}>
								Trading access for your owner account. These addresses are for signing, not deposits. Builder fee
								approval is shared across its API wallets.
							</p>
							{!agents.data?.length && (
								<p className="py-6 text-center text-sm text-fg-secondary">
									{walletsEmptyText(!!address, agents.isError, agents.isLoading)}
								</p>
							)}
						</div>
						<div className="grid gap-2 md:grid-cols-2">
							{agents.data?.map((row) => {
								const label = apiWalletBaseName(row.name) || "Unnamed";
								const expired = row.validUntil <= Date.now();
								const local = hasLocalKey(row.address);
								const feedback = removeFeedback?.address === row.address ? removeFeedback : null;
								return (
									<article key={row.address} data-api-wallet={row.address} className={cn(apiCard, "gap-2")}>
										<header className="flex items-center justify-between gap-2">
											<div className="flex min-w-0 items-center gap-2">
												<h3 className="truncate text-sm font-medium" title={label}>
													{label}
												</h3>
												<span
													role="img"
													title={expired ? "Expired" : "Authorized"}
													aria-label={expired ? "Expired" : "Authorized"}
													className={cn("size-1.5 shrink-0 rounded-full", expired ? "bg-warning" : "bg-success")}
												/>
											</div>
											<Button
												variant="ghost"
												intent="error"
												size="xs"
												disabled={busy || !canTrade}
												aria-label={`Remove API wallet ${label}`}
												onClick={() => {
													setPendingRemove(row.address);
													setRemoveFeedback(null);
												}}
											>
												Remove
											</Button>
										</header>
										<ApiWalletAddress address={row.address} name={label} />
										<div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-fg-muted">
											<span>{env}</span>
											<span data-wallet-owner title={address}>
												Owner {address ? `${address.slice(0, 6)}…${address.slice(-4)}` : "—"}
											</span>
											<span title={new Date(row.validUntil).toLocaleString()} className={cn(expired && "text-warning")}>
												{expired ? "Expired" : "Expires"}{" "}
												{new Date(row.validUntil).toLocaleDateString(undefined, {
													month: "short",
													day: "numeric",
													year: "2-digit",
												})}
											</span>
											<span>{walletFeeStatus(fee.isError, fee.data)}</span>
										</div>
										<div className="flex flex-wrap items-start gap-2 pt-1">
											<Button
												variant="secondary"
												intent="neutral"
												size="xs"
												disabled={busy || !local}
												title={exportTitle(local, row.name)}
												onClick={() => setExportTarget(row.address)}
											>
												Export key
											</Button>
											<Button
												variant="secondary"
												intent="neutral"
												size="xs"
												disabled={!canTrade || !canSignFee}
												title="Signed by the owner; applies to all agents of this account"
												aria-label={`Approve account fee for ${label}`}
												onClick={() => void updateFeeApproval(true)}
											>
												{feeApproved ? "Reapprove fee" : "Approve fee"}
											</Button>
											{address && (
												<AutoTraderControls
													key={`${address}:${env}:${tradingAddress}:${row.address}`}
													owner={address}
													account={tradingAddress ?? address}
													agent={row.address}
													validUntil={row.validUntil}
													resolveKey={() => localKey(row.address)}
												/>
											)}
										</div>
										{pendingRemove === row.address && (
											<fieldset
												aria-label={`Confirm removal of ${label}`}
												className="mt-1 flex min-w-0 flex-col gap-3 rounded-8 bg-error-soft p-3"
											>
												<p className="text-xs leading-relaxed">
													Revoke {label}'s trading access? Existing positions and submitted orders remain. Confirm with
													the owner wallet.
												</p>
												<div className="flex flex-wrap gap-2">
													<Button
														intent="error"
														size="xs"
														disabled={busy || !canTrade}
														onClick={() => void authorize(row)}
													>
														{busy ? "Confirm in wallet…" : "Confirm removal"}
													</Button>
													<Button
														variant="ghost"
														intent="neutral"
														size="xs"
														disabled={busy}
														onClick={() => {
															setPendingRemove(null);
															setRemoveFeedback(null);
														}}
													>
														Cancel
													</Button>
												</div>
											</fieldset>
										)}
										{feedback?.error && (
											<p role="alert" className={apiError}>
												{feedback.error}
											</p>
										)}
										{feedback?.message && <output className={apiMessage}>{feedback.message}</output>}
									</article>
								);
							})}
						</div>
						<p className={cn(apiNote, "px-4 py-1")}>
							Key export is available only for keys held on this device. Hyperliquid cannot recover private keys.
						</p>
					</section>
					<SubaccountsSection key={`subaccounts:${address ?? "none"}:${env}`} />
					<section className={apiCard}>
						<h2 className={apiCardTitle}>Trade from a script</h2>
						<p className={apiNote}>
							Save the generated file in your project folder. Check access, then preview an order before executing it.
						</p>
						<pre className="overflow-x-auto rounded-8 bg-control p-3 font-mono text-xs leading-relaxed text-fg-secondary">
							{SCRIPT_EXAMPLE}
						</pre>
					</section>
				</div>
			</div>
			<AutoTraderPanel />
			{exportTarget && address && (
				<ApiKeyExport
					key={`${address}:${env}:${exportTarget}`}
					owner={address}
					agent={exportTarget}
					network={env}
					resolveKey={() => localKey(exportTarget)}
					onClose={() => setExportTarget(null)}
					onSaved={() => {
						if (exportTarget.toLowerCase() === agent.toLowerCase()) setSaved(true);
					}}
				/>
			)}
		</main>
	);
}

function feeStatus(connected: boolean, failed: boolean, cap: number | undefined) {
	if (!connected) return "Wallet not connected";
	if (failed) return "Status unavailable";
	if (cap === undefined) return "Checking approval…";
	if (cap >= Number(builderFee)) return "Fee approved";
	return "Fee approval required";
}

function walletFeeStatus(failed: boolean, cap: number | undefined) {
	if (failed || cap === undefined) return "Fee not verified";
	if (cap >= Number(builderFee)) return `${builderFeeRate} approved`;
	return "Fee approval required";
}

function exportTitle(local: boolean, name: string) {
	if (local) return "Export API private key";
	if (apiWalletBaseName(name) === "X1 AutoTrader")
		return "Auto Trader keys are sealed for execution. Renew the key in Auto Trader instead.";
	return "Private key is unavailable on this device. Use your original backup.";
}

function walletsEmptyText(connected: boolean, failed: boolean, loading: boolean) {
	if (!connected) return "Connect a wallet to manage API access.";
	if (failed) return "Could not load API wallets.";
	if (loading) return "Loading API wallets…";
	return "No API wallets authorized.";
}

function FeeRow({ label, value, mono }: { label: string; value: string; mono?: boolean }) {
	return (
		<div className={cn("flex gap-x-4 gap-y-1", mono ? "flex-col" : "justify-between")}>
			<dt className="shrink-0 text-fg-muted">{label}</dt>
			<dd className={cn("min-w-0 break-all text-fg-secondary", mono && "font-mono")}>{value}</dd>
		</div>
	);
}

function ApiWalletAddress({ address, name }: { address: Address; name: string }) {
	const { copy, copied } = useCopyToClipboard(1800);
	return (
		<div className="flex min-w-0 items-center gap-1">
			<span title={address} className="min-w-0 truncate select-all font-mono text-xs text-fg-secondary">
				{address}
			</span>
			<button
				type="button"
				aria-label={copied ? `Copied API wallet address for ${name}` : `Copy API wallet address for ${name}`}
				title={copied ? "Copied" : "Copy API wallet address"}
				onClick={() => void copy(address)}
				className="inline-flex size-6 shrink-0 items-center justify-center rounded-4 text-fg-muted transition-colors hover:bg-control hover:text-fg focus-visible:outline-2 focus-visible:outline-stroke-focus"
			>
				{copied ? (
					<CheckIcon aria-hidden="true" className="size-3.5 text-success" />
				) : (
					<CopyIcon aria-hidden="true" className="size-3.5" />
				)}
			</button>
		</div>
	);
}
