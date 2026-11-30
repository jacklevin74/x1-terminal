import { Modal, ModalPopup, ModalTitle } from "@hypeterminal/ui";
import { t } from "@lingui/core/macro";
import { useEffect } from "react";
import { setMobileOrderSheetOpen, useMobileOrderSheetStore } from "@/stores/use-mobile-order-sheet-store";
import { useSelectedPrice } from "@/stores/use-orderbook-actions-store";
import { MobileTradeView } from "./mobile-trade-view";

export function MobileOrderSheet() {
	const open = useMobileOrderSheetStore((state) => state.open);
	const selectedPrice = useSelectedPrice();

	useEffect(() => {
		if (selectedPrice !== null) setMobileOrderSheetOpen(true);
	}, [selectedPrice]);

	return (
		<Modal open={open} onOpenChange={setMobileOrderSheetOpen}>
			<ModalPopup showClose={false} className="overflow-hidden bg-surface">
				<ModalTitle className="sr-only">{t`Place order`}</ModalTitle>
				<MobileTradeView onClose={() => setMobileOrderSheetOpen(false)} />
			</ModalPopup>
		</Modal>
	);
}
