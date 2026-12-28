import { CheckIcon, CopyIcon } from "@phosphor-icons/react";
import { useEffect, useRef, useState } from "react";
import { zeroAddress } from "viem";
import { useConnection } from "wagmi";
import { useCopyToClipboard } from "@/hooks/ui/use-copy-to-clipboard";
import { useTradingAccess } from "@/hooks/use-trading-access";
import { cn } from "@/lib/cn";
import { useHyperliquid, useHyperliquidClients, useInfo } from "@/lib/hyperliquid";
import { apiCard, apiCardTitle, apiError, apiField, apiLabel, apiMessage, apiNote } from "./api-styles";

export function SubaccountsSection() {
	const { address, connector } = useConnection();
	const { env } = useHyperliquid();
	const { user } = useHyperliquidClients();
	const { canTrade } = useTradingAccess();
	const accounts = useInfo(
		"subAccounts",
		{ user: address ?? zeroAddress },
		{ enabled: !!address, refetchOnWindowFocus: true, refetchOnMount: "always", refetchInterval: 30000 },
	);
	const rows = address
		? (accounts.data ?? []).filter((account) => account.master.toLowerCase() === address.toLowerCase())
		: [];
	const [name, setName] = useState("");
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const [message, setMessage] = useState<string | null>(null);
	const identity = useRef({ address, env });
	identity.current = { address, env };
	const locked = useRef(false),
		alive = useRef(true);
	useEffect(() => {
		alive.current = true;
		return () => {
			alive.current = false;
		};
	}, []);
	useEffect(() => {
		setName("");
		setError(null);
		setMessage(null);
	}, [address, env]);
	async function create() {
		if (locked.current) return;
		const trimmed = name.trim();
		if (!address || !user) {
			setError("Connect and unlock your owner wallet to create a subaccount.");
			return;
		}
		if (!trimmed || trimmed.length > 16) {
			setError("Use a subaccount name from 1 to 16 characters.");
			return;
		}
		const owner = address,
			network = env;
		const current = () => alive.current && identity.current.address === owner && identity.current.env === network;
		locked.current = true;
		setBusy(true);
		setError(null);
		setMessage("Confirm subaccount creation in your owner wallet. No funds will be transferred.");
		try {
			const result = await user.createSubAccount({ name: trimmed });
			if (!current()) return;
			setName("");
			setMessage(
				`Subaccount created: ${result.response.data}. No funds were transferred. This account is not connected to Auto Trader.`,
			);
			const refreshed = await accounts.refetch();
			if (current() && refreshed.isError)
				setError("Created successfully, but the account list could not be refreshed. Refresh accounts to check.");
		} catch (e) {
			if (current()) {
				setMessage(null);
				setError(
					`${e instanceof Error ? e.message : "Subaccount creation failed."} Refresh accounts before retrying to check whether creation succeeded.`,
				);
			}
		} finally {
			locked.current = false;
			if (alive.current) setBusy(false);
		}
	}
	return (
		// biome-ignore lint/correctness/useUniqueElementIds: stable URL hash anchor; useId would break the fragment
		<section id="subaccounts" aria-label="Subaccounts" className={cn(apiCard, "scroll-mt-20")}>
			<div className="flex flex-wrap items-center justify-between gap-3">
				<h2 className={apiCardTitle}>Subaccounts</h2>
				<button
					type="button"
					disabled={!address || busy}
					onClick={() => void accounts.refetch()}
					className="flex h-7 items-center rounded-8 px-3 text-xs font-medium text-fg transition-colors hover:bg-control disabled:cursor-not-allowed disabled:text-fg-disabled disabled:hover:bg-transparent"
				>
					Refresh accounts
				</button>
			</div>
			{address && (
				<div className="rounded-8 bg-control p-3 text-xs">
					<span className="block text-fg-muted">
						Connected owner, {connector?.name ?? "Wallet"}, {env}
					</span>
					<span className="mt-1 block break-all font-mono text-fg-secondary" data-subaccounts-owner={address}>
						{address}
					</span>
				</div>
			)}
			<p className={apiNote}>
				Subaccounts have separate trading balances under your owner account. Hyperliquid currently requires $100,000 in
				trading volume to unlock creation and enforces account limits. Creating one transfers no funds and does not
				start a bot.
			</p>
			<form
				className="flex flex-wrap items-end gap-3"
				onSubmit={(e) => {
					e.preventDefault();
					void create();
				}}
			>
				<label className={cn(apiLabel, "min-w-48 flex-1")}>
					Subaccount name
					<input
						aria-label="Subaccount name"
						maxLength={16}
						value={name}
						disabled={busy || !address}
						onChange={(e) => setName(e.target.value)}
						placeholder="e.g. HYPE strategy"
						className={apiField}
					/>
				</label>
				<button
					type="submit"
					disabled={!canTrade || busy || !address || !user || !name.trim()}
					className="h-9 rounded-8 bg-brand px-4 text-sm font-semibold text-fg-inverse transition-[filter] hover:brightness-110 disabled:cursor-not-allowed disabled:bg-control disabled:text-fg-disabled disabled:hover:brightness-100 max-md:h-10"
				>
					{busy ? "Confirm in wallet…" : "Create subaccount"}
				</button>
			</form>
			<p className={apiNote}>
				Signed by your owner wallet on {env}. Select a subaccount in the top-right menu to trade or configure Auto
				Trader for it. Funding transfers between accounts are not configured here.
			</p>
			{error && (
				<p role="alert" className={apiError}>
					{error}
				</p>
			)}
			{message && <output className={apiMessage}>{message}</output>}
			{rows.length ? (
				<ul className="grid gap-2 sm:grid-cols-2">
					{rows.map((account) => (
						<li key={account.subAccountUser} className="min-w-0 rounded-8 bg-control p-3">
							<span className="block truncate text-xs font-medium">{account.name}</span>
							<SubaccountAddress address={account.subAccountUser} />
						</li>
					))}
				</ul>
			) : (
				<p className="text-xs text-fg-muted">
					{!address
						? "Connect your owner wallet to view and create subaccounts."
						: accounts.isError
							? "Could not load subaccounts. Refresh accounts to retry."
							: accounts.isLoading
								? "Loading subaccounts…"
								: "No subaccounts found for the connected owner."}
				</p>
			)}
		</section>
	);
}
function SubaccountAddress({ address }: { address: string }) {
	const { copy, copied } = useCopyToClipboard(1800);
	return (
		<div className="mt-1 flex min-w-0 items-center gap-1">
			<span className="min-w-0 truncate font-mono text-xs text-fg-muted" title={address}>
				{address}
			</span>
			<button
				type="button"
				aria-label={`Copy subaccount address ${address}`}
				title={copied ? "Copied" : "Copy address"}
				onClick={() => void copy(address)}
				className="inline-flex size-6 shrink-0 items-center justify-center rounded-4 text-fg-muted transition-colors hover:bg-control-hover hover:text-fg"
			>
				{copied ? <CheckIcon className="size-3.5" /> : <CopyIcon className="size-3.5" />}
			</button>
		</div>
	);
}
