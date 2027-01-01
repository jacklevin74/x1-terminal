import { create } from "zustand";

interface OrderbookActionsState {
	selectedPrice: number | null;
	selectedSize: number | null;
}

interface OrderbookActions {
	setSelectedPrice: (price: number, size?: number) => void;
	clearSelectedPrice: () => void;
}

interface OrderbookActionsStore extends OrderbookActionsState {
	actions: OrderbookActions;
}

const useOrderbookActionsStore = create<OrderbookActionsStore>((set) => ({
	selectedPrice: null,
	selectedSize: null,
	actions: {
		setSelectedPrice: (price, size) => set({ selectedPrice: price, selectedSize: size ?? null }),
		clearSelectedPrice: () => set({ selectedPrice: null, selectedSize: null }),
	},
}));

export function useSelectedPrice() {
	return useOrderbookActionsStore((s) => s.selectedPrice);
}
export function useOrderbookActions() {
	return useOrderbookActionsStore((s) => s.actions);
}
export function getOrderbookActionsStore() {
	return useOrderbookActionsStore.getState();
}
