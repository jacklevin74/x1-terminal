import type { ExchangeClient, InfoClient, SubscriptionClient } from "@nktkas/hyperliquid";
import { useConnection, useWalletClient } from "wagmi";
import { createExchangeClient, getTradingClient } from "../clients";
import { guardExchangeClient } from "../guard-exchange-client";
import { useHyperliquid } from "../provider";
import { useAgentWallet } from "../signing/use-agent-wallet";
import { toHyperliquidWallet } from "../wallet";

export interface HyperliquidClients {
	info: InfoClient;
	subscription: SubscriptionClient;
	/** Exchange client using agent wallet - for L1 trading actions (order, cancel, etc.) */
	trading: ExchangeClient | null;
	/** Exchange client using user wallet - for EIP-712/user-signed actions such as approvals, transfers, and withdrawals. */
	user: ExchangeClient | null;
}

export function useHyperliquidClients(): HyperliquidClients {
	const { info, subscription, isTestnet, assertWriteAllowed } = useHyperliquid();
	const { signer, isReady: agentReady } = useAgentWallet();
	const { address } = useConnection();
	const { data: walletClient } = useWalletClient();

	const trading = (() => {
		if (!signer || !agentReady) return null;
		return guardExchangeClient(getTradingClient(signer, isTestnet), assertWriteAllowed);
	})();

	const user = (() => {
		if (!walletClient || !address) return null;
		const wallet = toHyperliquidWallet(walletClient, address);
		if (!wallet) return null;
		return guardExchangeClient(
			createExchangeClient(wallet, isTestnet, `user:${isTestnet}:${address.toLowerCase()}`),
			assertWriteAllowed,
		);
	})();

	return {
		info,
		subscription,
		trading,
		user,
	};
}
