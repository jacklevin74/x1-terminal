import { Modal, ModalContent, ModalFooter, ModalHeader, ModalPopup, ModalTitle } from "@hypeterminal/ui";
import { CaretDownIcon, CaretUpIcon, CheckIcon, CopyIcon } from "@phosphor-icons/react";
import { type ReactNode, useState } from "react";
import type { Address } from "viem";
import { useCopyToClipboard } from "@/hooks/ui/use-copy-to-clipboard";
import { cn } from "@/lib/cn";
import { agentApprovalCurrent, apiWalletBaseName } from "@/lib/trade/api-wallets";
import { Breadcrumb } from "../ui/breadcrumb";
import { ApiSelect } from "./api-select";
import {
	apiCard,
	apiDangerButton,
	apiError,
	apiField,
	apiMessage,
	apiNote,
	apiPage,
	apiPrimaryButton,
	apiTextAction,
} from "./api-styles";

type Agent = { name: string; address: Address; validUntil?: number | null };
interface Props {
	owner?: Address;
	network: string;
	agents?: readonly Agent[];
	loading: boolean;
	failed: boolean;
	name: string;
	agent: string;
	days: number;
	busy: boolean;
	canAuthorize: boolean;
	canTrade: boolean;
	onName: (value: string) => void;
	onAgent: (value: string) => void;
	onDays: (value: number) => void;
	onGenerate: () => void;
	onAuthorize: () => void;
	onRefresh: () => void;
	onRemove: (agent: Agent) => void;
	onRequestRemove: (address: string | null) => void;
	pendingRemove: string | null;
	feedback: { address: string; error?: string; message?: string } | null;
	error: string | null;
	message: string | null;
	backup: ReactNode;
	remoteKeys?: ReactNode;
}
function emptyText(connected: boolean, failed: boolean, loading: boolean) {
	if (!connected) return "Connect a wallet to manage API access.";
	if (failed) return "Could not load API wallets. Refresh to retry.";
	if (loading) return "Loading API wallets…";
	return "No API wallets authorized.";
}
export function ApiKeysView(props: Props) {
	const [ascending, setAscending] = useState(true);
	const agents = [...(props.agents ?? [])].sort(
		(a, b) =>
			(ascending ? 1 : -1) *
			apiWalletBaseName(a.name).localeCompare(apiWalletBaseName(b.name), undefined, {
				numeric: true,
				sensitivity: "base",
			}),
	);
	const removing = agents.find((a) => a.address === props.pendingRemove);
	const removalFeedback = props.feedback?.address === removing?.address ? props.feedback : null;
	return (
		<main className={apiPage}>
			<div className="flex flex-col gap-2">
				<header className="pb-3">
					<Breadcrumb parent="API" current="API keys" to="/API" />
					<h1 className="mt-2 text-lg font-semibold">API keys</h1>
					<p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-fg-muted">
						<span>{props.network}</span>
						<span className={cn("break-all select-all", props.owner && "font-mono")}>
							{props.owner ?? "Connect your wallet to manage API access"}
						</span>
					</p>
				</header>
				<section aria-label="Authorize API wallet" className={apiCard}>
					<div className="grid items-end gap-3 lg:grid-cols-[minmax(160px,1fr)_minmax(220px,1.5fr)_auto_auto]">
						<label className="block">
							<span className="sr-only">API wallet name</span>
							<input
								aria-label="API wallet name"
								value={props.name}
								placeholder="The name for the API wallet, e.g. my_api_wallet"
								maxLength={16}
								onChange={(e) => props.onName(e.target.value)}
								disabled={props.busy}
								className={apiField}
							/>
						</label>
						<div className="relative">
							<label>
								<span className="sr-only">API wallet address</span>
								<input
									aria-label="API wallet address"
									value={props.agent}
									onChange={(e) => props.onAgent(e.target.value)}
									disabled={props.busy}
									placeholder="Address of API wallet, e.g. 0x123…"
									className={cn(apiField, "pr-24")}
								/>
							</label>
							<button
								type="button"
								onClick={props.onGenerate}
								disabled={props.busy || !props.owner}
								className={cn(apiTextAction, "absolute inset-y-0 right-3")}
							>
								Generate
							</button>
						</div>
						<div className="block">
							<span className="sr-only">API wallet expiry</span>
							<ApiSelect
								aria-label="API wallet expiry"
								value={props.days}
								disabled={props.busy}
								onChange={(e) => props.onDays(Number(e.target.value))}
							>
								{[7, 30, 90, 180].map((days) => (
									<option key={days} value={days}>
										{days} days
									</option>
								))}
							</ApiSelect>
						</div>
						<button
							type="button"
							disabled={!props.canAuthorize}
							onClick={props.onAuthorize}
							className={apiPrimaryButton}
						>
							{props.busy ? "Confirm in wallet…" : "Authorize API Wallet"}
						</button>
					</div>
					{props.backup}
					<p className={apiNote}>
						Do not fund API wallet addresses. Fund your trading account. Generated keys must be backed up before
						authorization.
					</p>
					{props.error && (
						<p role="alert" className={apiError}>
							{props.error}
						</p>
					)}
					{props.message && <output className={apiMessage}>{props.message}</output>}
				</section>
				{props.remoteKeys}
				<section aria-label="API wallets" className={apiCard}>
					<div className="overflow-x-auto">
						<table className="w-full min-w-[780px] table-fixed text-left text-xs">
							<colgroup>
								<col className="w-[22%]" />
								<col className="w-[49%]" />
								<col className="w-[21%]" />
								<col className="w-[8%]" />
							</colgroup>
							<thead>
								<tr className="text-2xs uppercase tracking-micro text-fg-muted">
									<th className="py-2 pr-4 font-normal" aria-sort={ascending ? "ascending" : "descending"}>
										<button
											type="button"
											onClick={() => setAscending((v) => !v)}
											className="inline-flex items-center gap-2 uppercase"
										>
											API Wallet Name{" "}
											{ascending ? (
												<CaretDownIcon aria-hidden="true" className="size-3" />
											) : (
												<CaretUpIcon aria-hidden="true" className="size-3" />
											)}
										</button>
									</th>
									<th className="py-2 pr-4 font-normal">API Wallet Address</th>
									<th className="py-2 pr-4 font-normal">Valid Until</th>
									<th className="sticky right-0 z-10 bg-surface py-2 pl-2 font-normal">Action</th>
								</tr>
							</thead>
							<tbody>
								{agents.map((agent) => {
									const label = apiWalletBaseName(agent.name) || "Unnamed",
										expired = !agentApprovalCurrent(agent.validUntil);
									return (
										<tr key={agent.address} data-api-wallet={agent.address} className="border-t border-stroke-faint">
											<td className="truncate py-2 pr-4" title={label}>
												{label}
											</td>
											<td className="py-2 pr-4">
												<KeyAddress address={agent.address} name={label} />
											</td>
											<td
												className={cn("whitespace-nowrap py-2 pr-4", expired && "text-warning")}
												title={
													agent.validUntil == null ? "Does not expire" : new Date(agent.validUntil).toLocaleString()
												}
											>
												{agent.validUntil == null ? "Does not expire" : new Date(agent.validUntil).toLocaleString()}
												{expired && " (Expired)"}
											</td>
											<td className="sticky right-0 z-10 bg-surface py-2 pl-2">
												<button
													type="button"
													aria-label={`Remove API wallet ${label}`}
													onClick={() => props.onRequestRemove(agent.address)}
													disabled={props.busy || !props.canTrade}
													className="text-error transition-colors hover:brightness-125 disabled:cursor-not-allowed disabled:text-fg-disabled"
												>
													Remove
												</button>
											</td>
										</tr>
									);
								})}
							</tbody>
						</table>
					</div>
					{!agents.length && (
						<p className="py-4 text-center text-xs text-fg-muted">
							{emptyText(!!props.owner, props.failed, props.loading)}
						</p>
					)}
					<div className="flex justify-end">
						<button
							type="button"
							disabled={props.busy || !props.owner}
							onClick={props.onRefresh}
							className={apiTextAction}
						>
							Refresh wallets
						</button>
					</div>
				</section>
				{removing && (
					<Modal
						open
						onOpenChange={(open) => {
							if (!open && !props.busy) props.onRequestRemove(null);
						}}
					>
						<ModalPopup size="sm">
							<ModalHeader>
								<ModalTitle>Remove {apiWalletBaseName(removing.name) || "Unnamed"}?</ModalTitle>
							</ModalHeader>
							<ModalContent className="space-y-3">
								<p className="break-all font-mono text-xs text-fg-muted">{removing.address}</p>
								<p className="text-xs leading-relaxed text-fg-secondary">
									Revoke this key’s trading access with the connected owner wallet. Existing positions and submitted
									orders remain.
								</p>
								{removalFeedback?.error && (
									<p role="alert" className={apiError}>
										{removalFeedback.error}
									</p>
								)}
								{removalFeedback?.message && <output className={apiMessage}>{removalFeedback.message}</output>}
							</ModalContent>
							<ModalFooter>
								<button
									type="button"
									disabled={props.busy}
									onClick={() => props.onRequestRemove(null)}
									className="h-9 px-4 text-sm text-fg-muted transition-colors hover:text-fg"
								>
									Cancel
								</button>
								<button
									type="button"
									disabled={props.busy || !props.canTrade}
									onClick={() => props.onRemove(removing)}
									className={apiDangerButton}
								>
									{props.busy ? "Confirm in wallet…" : "Confirm removal"}
								</button>
							</ModalFooter>
						</ModalPopup>
					</Modal>
				)}
			</div>
		</main>
	);
}
function KeyAddress({ address, name }: { address: Address; name: string }) {
	const { copy, copied } = useCopyToClipboard(1800);
	return (
		<div className="flex min-w-0 items-center gap-2">
			<span className="truncate select-all font-mono" title={address}>
				{address}
			</span>
			<button
				type="button"
				aria-label={`Copy API wallet address for ${name}`}
				onClick={() => void copy(address)}
				className="shrink-0 text-fg-muted transition-colors hover:text-fg"
			>
				{copied ? <CheckIcon className="size-3.5 text-success" /> : <CopyIcon className="size-3.5" />}
			</button>
		</div>
	);
}
