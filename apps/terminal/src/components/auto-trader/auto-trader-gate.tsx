import { Button } from "@hypeterminal/ui";
import { Trans } from "@lingui/react/macro";
import { useState } from "react";
import { useGlobalSettingsActions } from "@/stores/use-global-settings-store";
import { WalletModal } from "../trade/components/wallet-modal";

interface Props {
	reason: "network" | "wallet";
}

export function AutoTraderGate({ reason }: Props) {
	const [open, setOpen] = useState(false);
	const { setNetwork } = useGlobalSettingsActions();

	if (reason === "network")
		return (
			<output className="flex flex-col items-center gap-4 rounded-8 bg-surface p-10 text-center">
				<span className="text-sm text-fg-secondary">
					<Trans>The hosted Auto Trader service supports Mainnet only.</Trans>
				</span>
				<Button variant="filled" intent="brand" size="md" onClick={() => setNetwork("mainnet")}>
					<Trans>Switch to Mainnet</Trans>
				</Button>
			</output>
		);

	return (
		<div className="flex flex-col items-center gap-4 rounded-8 bg-surface p-10 text-center">
			<p className="text-sm text-fg-secondary">
				<Trans>Connect a wallet to configure Auto Trader.</Trans>
			</p>
			<Button variant="filled" intent="brand" size="md" onClick={() => setOpen(true)}>
				<Trans>Connect Wallet</Trans>
			</Button>
			<WalletModal open={open} onOpenChange={setOpen} />
		</div>
	);
}
