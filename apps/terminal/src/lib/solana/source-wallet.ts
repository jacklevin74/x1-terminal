import { PublicKey, type Transaction } from "@solana/web3.js";
export type SolSourceKind = "phantom";
export interface SolSourceWallet {
	connected?: boolean;
	isConnected?: boolean;
	on?(event: string, callback: () => void): unknown;
	off?(event: string, callback: () => void): void;
	removeListener?(event: string, callback: () => void): void;
	publicKey?: { toBase58(): string } | null;
	connect(): Promise<unknown>;
	signAndSendTransaction?(transaction: Transaction): Promise<{ signature: string }>;
}
export function getSolSourceWallet(_kind: SolSourceKind): SolSourceWallet | undefined {
	if (typeof window === "undefined") return undefined;
	return (window as Window & { phantom?: { solana?: SolSourceWallet } }).phantom?.solana;
}
export async function connectSolSource(_kind: SolSourceKind, provider: SolSourceWallet): Promise<PublicKey> {
	const result = await provider.connect();
	const key = provider.publicKey ?? (result as { publicKey?: { toBase58(): string } } | null)?.publicKey;
	if (!key || typeof key.toBase58 !== "function") throw new Error("Wallet did not return its Solana address.");
	return new PublicKey(key.toBase58());
}
export function formatSolLamports(value: bigint): string {
	const whole = value / 1_000_000_000n;
	const fraction = (value % 1_000_000_000n).toString().padStart(9, "0").replace(/0+$/, "");
	return `${whole}${fraction ? `.${fraction}` : ""}`;
}
