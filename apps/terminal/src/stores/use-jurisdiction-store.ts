import { create } from "zustand";

export type JurisdictionStatus = "checking" | "allowed" | "restricted" | "unavailable";

interface JurisdictionStore {
	status: JurisdictionStatus;
}

export const useJurisdictionStore = create<JurisdictionStore>()(() => ({ status: "checking" }));

export function useJurisdictionStatus(): JurisdictionStatus {
	return useJurisdictionStore((state) => state.status);
}
