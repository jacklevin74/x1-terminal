import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { OrderGuide } from "@/components/pages/order-guide";
import { ORDER_TYPES } from "@/config/trade";

vi.mock("@lingui/core/macro", () => ({ t: (str: TemplateStringsArray) => str[0] }));
vi.mock("@tanstack/react-router", () => ({
	Link: ({ children, "aria-current": current }: React.ComponentProps<"span">) => (
		<span aria-current={current}>{children}</span>
	),
}));

it.each(ORDER_TYPES)("explains %s and its availability", (type) => {
	const html = renderToStaticMarkup(<OrderGuide type={type} />);
	expect(html).toContain("Example");
	expect(html).toContain("What to watch for");
	expect(html).toContain(
		["market", "limit", "scale", "twap", "chase"].includes(type) ? "Spot and perpetuals" : "Perpetuals only",
	);
	expect(html.includes("Keep the original ticket open")).toBe(["chase", "trailingStop"].includes(type));
	expect(html.match(/aria-current="page"/g)).toHaveLength(1);
});
