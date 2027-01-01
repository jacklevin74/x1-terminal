import { i18n, type MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import { checkJurisdiction } from "@/lib/jurisdiction";
import { type JurisdictionStatus, useJurisdictionStore } from "@/stores/use-jurisdiction-store";

const CHECK_TIMEOUT_MS = 4000;

export type TradingBlock = Exclude<JurisdictionStatus, "allowed">;

export function getTradingBlockMessage(status: TradingBlock): MessageDescriptor {
	if (status === "checking") {
		return msg`Checking whether trading is available in your location. Try again in a moment.`;
	}
	if (status === "restricted") {
		return msg`Trading, deposits and transfers are not available in your jurisdiction. You can still browse markets, charts and account data.`;
	}
	return msg`We could not verify that trading is available in your location, so trading, deposits and transfers are disabled. You can still browse markets, charts and account data.`;
}

let activeCheck: AbortController | null = null;

export function startJurisdictionCheck(failOpen: boolean = import.meta.env.DEV): () => void {
	activeCheck?.abort();
	const controller = new AbortController();
	activeCheck = controller;
	useJurisdictionStore.setState({ status: "checking" });

	function settle(status: JurisdictionStatus) {
		clearTimeout(timeout);
		if (activeCheck !== controller) return;
		activeCheck = null;
		useJurisdictionStore.setState({ status });
	}

	const failed: JurisdictionStatus = failOpen ? "allowed" : "unavailable";
	const timeout = setTimeout(() => {
		settle(failed);
		controller.abort();
	}, CHECK_TIMEOUT_MS);

	checkJurisdiction(controller.signal).then(
		(restricted) => settle(restricted ? "restricted" : "allowed"),
		() => settle(failed),
	);

	return () => {
		clearTimeout(timeout);
		if (activeCheck === controller) activeCheck = null;
		controller.abort();
	};
}

export function assertTradingAllowed(): void {
	const { status } = useJurisdictionStore.getState();
	if (status !== "allowed") throw new Error(i18n._(getTradingBlockMessage(status)));
}
