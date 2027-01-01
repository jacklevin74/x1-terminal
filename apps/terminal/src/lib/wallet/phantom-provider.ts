import type { EIP1193Provider } from "viem";

type PhantomWindow = Window & {
	phantom?: { ethereum?: EIP1193Provider };
	ethereum?: EIP1193Provider & { isPhantom?: boolean; providers?: (EIP1193Provider & { isPhantom?: boolean })[] };
};
interface AnnouncedProvider {
	info?: { rdns?: string };
	provider?: EIP1193Provider;
}
let announcedPhantom: EIP1193Provider | undefined;
if (typeof window !== "undefined") {
	window.addEventListener("eip6963:announceProvider", (event) => {
		const detail = (event as CustomEvent<AnnouncedProvider>).detail;
		if (detail?.info?.rdns === "app.phantom" && detail.provider) announcedPhantom = detail.provider;
	});
	window.dispatchEvent(new Event("eip6963:requestProvider"));
}
export function getPhantomProvider() {
	if (typeof window === "undefined") return undefined;
	const w = window as PhantomWindow;
	const injected = w.ethereum?.providers?.find((p) => p.isPhantom) ?? (w.ethereum?.isPhantom ? w.ethereum : undefined);
	return w.phantom?.ethereum ?? announcedPhantom ?? injected;
}
