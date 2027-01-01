import { useEffect } from "react";
import { startJurisdictionCheck } from "@/lib/trading-access";

interface Props {
	failOpen?: boolean;
}

export function JurisdictionCheck({ failOpen }: Props) {
	useEffect(() => startJurisdictionCheck(failOpen), [failOpen]);
	return null;
}
