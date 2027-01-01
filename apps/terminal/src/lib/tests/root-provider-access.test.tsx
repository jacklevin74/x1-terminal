// @vitest-environment jsdom
import { useHyperliquid } from "@hypeterminal/hl-react";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";
import { getRootProviderContext, RootProvider } from "@/providers/root";
import { useJurisdictionStore } from "@/stores/use-jurisdiction-store";

vi.mock("@/lib/hyperliquid/markets", () => ({
	MarketsProvider: ({ children }: { children: React.ReactNode }) => children,
}));

afterEach(() => vi.unstubAllGlobals());

function Site() {
	const { assertWriteAllowed } = useHyperliquid();
	return (
		<button
			type="button"
			onClick={(e) => {
				try {
					assertWriteAllowed();
					e.currentTarget.textContent = "sent";
				} catch {
					e.currentTarget.textContent = "blocked";
				}
			}}
		>
			Order book
		</button>
	);
}

it.each([
	[{ restricted: true }, "restricted", "blocked"],
	[{ restricted: false }, "allowed", "sent"],
])("the app mounts for %o and exchange writes follow the check", async (body, status, outcome) => {
	useJurisdictionStore.setState({ status: "checking" });
	vi.stubGlobal(
		"fetch",
		vi.fn(async () => new Response(JSON.stringify(body))),
	);
	const host = document.createElement("div");
	const root = createRoot(host);
	const { queryClient } = getRootProviderContext();
	await act(async () =>
		root.render(
			<RootProvider queryClient={queryClient}>
				<Site />
			</RootProvider>,
		),
	);
	expect(host.textContent).toBe("Order book");
	expect(useJurisdictionStore.getState().status).toBe(status);
	const button = host.querySelector("button")!;
	button.dispatchEvent(new MouseEvent("click", { bubbles: true }));
	document.body.append(host);
	await act(async () => button.click());
	expect(button.textContent).toBe(outcome);
	await act(async () => root.unmount());
	host.remove();
});
