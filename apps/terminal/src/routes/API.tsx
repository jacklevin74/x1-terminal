import { createFileRoute } from "@tanstack/react-router";
import { ApiShell } from "@/components/api-wallets/api-shell";
import { ApiWalletsPage } from "@/components/api-wallets/api-wallets-page";
import { buildPageHead } from "@/lib/seo";
export const Route = createFileRoute("/API")({
	head: () => buildPageHead({ title: "API", path: "/API", noIndex: true }),
	component: () => (
		<ApiShell>
			<ApiWalletsPage />
		</ApiShell>
	),
});
