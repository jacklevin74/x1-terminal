import { Button, Modal, ModalContent, ModalHeader, ModalPopup, ModalTitle } from "@hypeterminal/ui";
import { useLingui } from "@lingui/react/macro";
import { useTradingAccess } from "@/hooks/use-trading-access";
import { TradingAccessNotice } from "../../components/trading-access-notice";

interface Props {
	onClose: () => void;
}

export function TransfersBlockedModal({ onClose }: Props) {
	const { t } = useLingui();
	const { status, blockedLabel, blockedMessage } = useTradingAccess();
	return (
		<Modal open onOpenChange={onClose}>
			<ModalPopup size="sm">
				<ModalHeader>
					<ModalTitle>{status === "checking" ? blockedLabel : t`Deposits and withdrawals unavailable`}</ModalTitle>
				</ModalHeader>
				<ModalContent className="flex flex-col gap-4">
					{status === "checking" && <output className="text-xs text-fg-muted text-pretty">{blockedMessage}</output>}
					<TradingAccessNotice />
					<Button variant="filled" intent="neutral" size="md" onClick={onClose} className="w-full">
						{t`Close`}
					</Button>
				</ModalContent>
			</ModalPopup>
		</Modal>
	);
}
