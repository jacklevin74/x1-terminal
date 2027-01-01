import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { BookMidPrice } from "@/components/trade/orderbook/book-mid-price";

vi.mock("@lingui/react/macro", () => ({ useLingui: () => ({ t: String.raw }) }));

const text = (price: number | undefined, decimals: number) =>
	renderToStaticMarkup(<BookMidPrice price={price} decimals={decimals} />).replace(/<[^>]*>/g, "");

describe("BookMidPrice", () => {
	it.each([
		[995.415, 2, "995.42"],
		[995.41, 2, "995.41"],
		[1000.15, 1, "1,000.2"],
		[1000.1, 1, "1,000.1"],
		[47712.5, 0, "47,713"],
	])("shows %s with the %i decimals of the book rows", (price, decimals, expected) => {
		expect(text(price, decimals)).toBe(expected);
	});
});
