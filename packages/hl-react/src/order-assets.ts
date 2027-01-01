import type { ExchangeMethod, ExchangeParams } from "./types/clients";

type Params<M extends ExchangeMethod> = NonNullable<ExchangeParams<M>>;
type OrderAssetId = Params<"order">["orders"][number]["a"];

/** Lists the asset of every order in a request. Returns null for methods that do not place or change orders. */
export function getOrderAssetIds<M extends ExchangeMethod>(
	method: M,
	params: ExchangeParams<M>,
): OrderAssetId[] | null {
	switch (method) {
		case "order":
			return (params as Params<"order">).orders.map((order) => order.a);
		case "modify":
			return [(params as Params<"modify">).order.a];
		case "batchModify":
			return (params as Params<"batchModify">).modifies.map((modify) => modify.order.a);
		case "twapOrder":
			return [(params as Params<"twapOrder">).twap.a];
		default:
			return null;
	}
}

export type AssertCanOrder = (assetIds: readonly OrderAssetId[]) => void;
