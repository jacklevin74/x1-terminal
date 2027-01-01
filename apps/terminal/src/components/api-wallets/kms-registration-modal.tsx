import { Modal, ModalContent, ModalFooter, ModalHeader, ModalPopup, ModalTitle } from "@hypeterminal/ui";
import { useState } from "react";
import type { Address } from "viem";
import { useTradingAccess } from "@/hooks/use-trading-access";
import type { Ec2Key } from "@/lib/ec2-keys/api";
import {
	CAP_CEILINGS,
	CAP_NAMES,
	type CapName,
	hasDetails,
	isValidCap,
	limitsOf,
	NO_LIMITS,
	type RegistrationBinding,
	type RegistrationDex,
	type RegistrationLimits,
} from "@/lib/ec2-keys/registration";
import { ApiSelect } from "./api-select";
import { apiError, apiField, apiLabel, apiMessage, apiPrimaryButton } from "./api-styles";

const CAP_LABEL: Record<CapName, string> = {
	maxGrossLev: "Max gross leverage (×)",
	maxOrderUsd: "Max order (USD)",
	maxLeverageSetting: "Max leverage setting (×)",
	maxOrdersPerMin: "Max orders per minute",
};

interface Props {
	kmsKey: Ec2Key;
	owner: Address;
	subaccounts: { name: string; subAccountUser: Address }[];
	busy: boolean;
	message: string | null;
	error: string | null;
	onClose: () => void;
	onSubmit: (binding: RegistrationBinding, limits: RegistrationLimits) => void;
}

export function KmsRegistrationModal({ kmsKey, owner, subaccounts, busy, message, error, onClose, onSubmit }: Props) {
	const { canTrade } = useTradingAccess();
	const registration = hasDetails(kmsKey.registration) && kmsKey.registration.registered ? kmsKey.registration : null;
	const [vault, setVault] = useState<string>(registration?.vault ?? "");
	const [limits, setLimits] = useState<RegistrationLimits>(registration ? limitsOf(registration) : NO_LIMITS);
	const valid = CAP_NAMES.every((name) => isValidCap(name, limits[name]));
	const binding: RegistrationBinding = vault
		? { vault: vault as Address, mainAccount: null }
		: { vault: null, mainAccount: owner };
	const submitLabel = registration ? "Sign new limits" : "Sign registration";
	return (
		<Modal
			open
			onOpenChange={(open) => {
				if (!open && !busy) onClose();
			}}
		>
			<ModalPopup size="sm">
				<ModalHeader>
					<ModalTitle>{registration ? `Signer limits for ${kmsKey.name}` : `Register ${kmsKey.name}`}</ModalTitle>
				</ModalHeader>
				<ModalContent className="space-y-3">
					<p className="break-all font-mono text-xs text-fg-muted">{kmsKey.agent}</p>
					<div className={apiLabel}>
						<span>Trading account</span>
						<ApiSelect
							aria-label="Trading account"
							value={vault}
							disabled={busy || !!registration}
							onChange={(e) => setVault(e.target.value)}
						>
							<option value="">Main account</option>
							{registration?.vault && !subaccounts.some((s) => s.subAccountUser === registration.vault) && (
								<option value={registration.vault}>{registration.vault}</option>
							)}
							{subaccounts.map((account) => (
								<option key={account.subAccountUser} value={account.subAccountUser}>
									{account.name} · {account.subAccountUser.slice(0, 8)}…
								</option>
							))}
						</ApiSelect>
					</div>
					<div className="grid grid-cols-2 gap-3">
						{CAP_NAMES.map((name) => (
							<label key={name} className={apiLabel}>
								<span>{CAP_LABEL[name]}</span>
								<input
									aria-label={CAP_LABEL[name]}
									inputMode="decimal"
									value={limits[name]}
									placeholder={`${CAP_CEILINGS[name]} (ceiling)`}
									aria-invalid={!isValidCap(name, limits[name])}
									disabled={busy}
									onChange={(e) => setLimits({ ...limits, [name]: e.target.value.trim() })}
									className={apiField}
								/>
							</label>
						))}
					</div>
					<div className={apiLabel}>
						<span>Markets</span>
						<ApiSelect
							aria-label="Markets"
							value={limits.dexes.length === 1 ? limits.dexes[0] || "main" : "all"}
							disabled={busy}
							onChange={(e) => setLimits({ ...limits, dexes: dexesFor(e.target.value) })}
						>
							<option value="all">Main and xyz</option>
							<option value="main">Main only</option>
							<option value="xyz">xyz only</option>
						</ApiSelect>
					</div>
					<p className="text-xs text-fg-muted">
						{registration
							? "Replaces all limits. A blank limit uses the signer’s ceiling. The trading account cannot be changed."
							: "Registers this key with the signer, disabled. A blank limit uses the signer’s ceiling, and the trading account cannot be changed later. Enable signing afterwards with a second signature."}
					</p>
					{!valid && (
						<p className={apiError}>Limits must be positive numbers no higher than the ceiling shown in each field.</p>
					)}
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
						onClick={onClose}
						className="h-9 px-4 text-sm text-fg-muted transition-colors hover:text-fg"
					>
						Cancel
					</button>
					<button
						type="button"
						disabled={!canTrade || busy || !valid}
						onClick={() => onSubmit(binding, limits)}
						className={apiPrimaryButton}
					>
						{busy ? "Confirm in wallet…" : submitLabel}
					</button>
				</ModalFooter>
			</ModalPopup>
		</Modal>
	);
}

function dexesFor(choice: string): RegistrationDex[] {
	if (choice === "main") return [""];
	if (choice === "xyz") return ["xyz"];
	return [];
}
