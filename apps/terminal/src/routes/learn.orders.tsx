import { createFileRoute } from "@tanstack/react-router";
import { ApiShell } from "@/components/api-wallets/api-shell";
import { OrderGuide } from "@/components/pages/order-guide";
import { ORDER_TYPES } from "@/config/trade";
import { buildPageHead } from "@/lib/seo";

export const Route = createFileRoute("/learn/orders")({
	validateSearch: (search) => ({ type: ORDER_TYPES.find((type) => type === search.type) ?? "market" }),
	head: () => buildPageHead({ title: "Order types", path: "/learn/orders" }),
	component: GuidePage,
});

function GuidePage() {
	const { type } = Route.useSearch();
	return (
		<ApiShell>
			<OrderGuide type={type} />
		</ApiShell>
	);
}
