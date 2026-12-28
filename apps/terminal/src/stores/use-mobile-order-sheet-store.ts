import { create } from "zustand";

export const useMobileOrderSheetStore = create<{ open: boolean }>()(() => ({ open: false }));

export function setMobileOrderSheetOpen(open: boolean) {
	useMobileOrderSheetStore.setState({ open });
}

export function openMobileOrderSheet() {
	setMobileOrderSheetOpen(true);
}
