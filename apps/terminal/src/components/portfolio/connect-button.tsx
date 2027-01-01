import { Button } from "@hypeterminal/ui";
import { useState } from "react";
import { cn } from "@/lib/cn";
import { WalletModal } from "../trade/components/wallet-modal";

interface Props {
	className?: string;
}

export function ConnectButton({ className }: Props) {
	const [open, setOpen] = useState(false);
	return (
		<>
			<Button
				variant="filled"
				intent="brand"
				size="md"
				className={cn("w-full", className)}
				onClick={() => setOpen(true)}
			>
				Connect Wallet
			</Button>
			<WalletModal open={open} onOpenChange={setOpen} />
		</>
	);
}
