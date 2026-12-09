import { createFileRoute } from "@tanstack/react-router";
import { ApiShell } from "@/components/api-wallets/api-shell";
import { apiPage } from "@/components/api-wallets/api-styles";
import { AutoTraderPanel } from "@/components/auto-trader/auto-trader-panel";
import { buildPageHead } from "@/lib/seo";
export const Route = createFileRoute("/auto-trader")({
	head: () => buildPageHead({ title: "Auto Trader", path: "/auto-trader", noIndex: true }),
	component: () => (
		<ApiShell>
			<main className={apiPage}>
				<AutoTraderPanel page />
			</main>
		</ApiShell>
	),
});
