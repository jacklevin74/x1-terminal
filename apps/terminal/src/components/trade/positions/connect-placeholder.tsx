import { Button, Table, TableHead, TableHeader, TableRow } from "@hypeterminal/ui";
import { t } from "@lingui/core/macro";
import { useState } from "react";
import { cn } from "@/lib/cn";
import { WalletModal } from "../components/wallet-modal";
import { Placeholder } from "./placeholder";
import { accountHeadClass, accountNumHeadClass, accountTableClass } from "./positions-panel-table-styles";

interface Props {
	message: string;
	headings: readonly { label: string; numeric: boolean }[];
}

export function ConnectPlaceholder({ message, headings }: Props) {
	const [walletModalOpen, setWalletModalOpen] = useState(false);
	return (
		<div className="flex min-h-0 flex-1 flex-col">
			<div className="shrink-0 overflow-x-auto scrollbar-none">
				<Table className={accountTableClass}>
					<TableHeader>
						<TableRow>
							{headings.map((heading) => (
								<TableHead
									key={heading.label}
									scope="col"
									className={cn(accountHeadClass, "h-9 px-3", heading.numeric && accountNumHeadClass)}
								>
									{heading.label}
								</TableHead>
							))}
						</TableRow>
					</TableHeader>
				</Table>
			</div>
			<div className="min-h-0 flex-1">
				<Placeholder
					action={
						<Button variant="secondary" intent="neutral" size="xs" onClick={() => setWalletModalOpen(true)}>
							{t`Connect Wallet`}
						</Button>
					}
				>
					{message}
				</Placeholder>
			</div>
			<WalletModal open={walletModalOpen} onOpenChange={setWalletModalOpen} />
		</div>
	);
}
