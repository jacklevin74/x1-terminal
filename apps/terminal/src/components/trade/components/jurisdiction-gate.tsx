import { Button } from "@hypeterminal/ui";
import { t } from "@lingui/core/macro";
import { type ReactNode, useEffect, useId, useState } from "react";
import { useConnection } from "wagmi";
import { checkJurisdiction, RESTRICTED_JURISDICTION_MESSAGE } from "@/lib/jurisdiction";
import { ExportKeyModal } from "./export-key-modal";

const ATTEMPT_TIMEOUT_MS = 4000;
// Waits before the second and third attempts; after the third failure the gate stops and asks the user to retry.
const RETRY_DELAYS_MS = [500, 1500];

// Local servers (vite dev, vite preview) have no /api/jurisdiction, so a failed check must not block local work.
function isLocalBuild() {
	return (
		import.meta.env.DEV ||
		(typeof window !== "undefined" && ["localhost", "127.0.0.1", "[::1]"].includes(window.location.hostname))
	);
}

interface Props {
	children: ReactNode;
	/** Mount the app when the check cannot complete. Defaults to local builds only; deployed builds fail closed. */
	failOpen?: boolean;
}

export function JurisdictionGate({ children, failOpen = isLocalBuild() }: Props) {
	const [state, setState] = useState<"checking" | "allowed" | "restricted" | "unverified">("checking");
	const [exportOpen, setExportOpen] = useState(false);
	const { address, connector, isConnected } = useConnection();
	const titleId = useId();
	useEffect(() => {
		if (state !== "checking") return;
		let active = true;
		let abort = () => {};
		let retryTimer: number | undefined;
		const attempt = (index: number) => {
			const controller = new AbortController();
			abort = () => controller.abort();
			const timeout = window.setTimeout(abort, ATTEMPT_TIMEOUT_MS);
			void checkJurisdiction(controller.signal)
				.then((restricted) => {
					if (active) setState(restricted ? "restricted" : "allowed");
				})
				.catch(() => {
					if (!active) return;
					if (failOpen) setState("allowed");
					else if (index < RETRY_DELAYS_MS.length)
						retryTimer = window.setTimeout(() => attempt(index + 1), RETRY_DELAYS_MS[index]);
					else setState("unverified");
				})
				.finally(() => window.clearTimeout(timeout));
		};
		attempt(0);
		return () => {
			active = false;
			abort();
			window.clearTimeout(retryTimer);
		};
	}, [state, failOpen]);

	if (state === "checking") {
		return (
			<main className="flex min-h-dvh items-center justify-center bg-background p-3 text-fg">
				<output className="text-xs text-fg-muted">Checking availability…</output>
			</main>
		);
	}
	if (state === "allowed") return children;

	const canExport = isConnected && !!address && connector?.id === "x1";
	const unverified = state === "unverified";

	return (
		<main className="flex min-h-dvh items-center justify-center bg-background p-3 text-fg">
			<section aria-labelledby={titleId} className="flex w-full max-w-md flex-col gap-4 rounded-8 bg-surface p-6">
				<h1 id={titleId} className="text-lg font-medium text-fg">
					{unverified ? t`Unable to verify your location` : "Restricted jurisdiction"}
				</h1>
				<p role="alert" className="text-xs text-fg-secondary text-pretty">
					{unverified
						? t`We could not confirm that our products and services are available in your location, so the terminal has not been loaded. Check your connection, allow this site in any content blocker, then retry.`
						: RESTRICTED_JURISDICTION_MESSAGE}
				</p>
				{unverified ? (
					<Button size="sm" className="self-start" onClick={() => setState("checking")}>
						{t`Retry`}
					</Button>
				) : (
					<p className="text-xs text-fg-muted">Our products and services are unavailable to U.S. users.</p>
				)}
				{canExport && (
					<Button
						variant="secondary"
						intent="neutral"
						size="sm"
						className="self-start"
						onClick={() => setExportOpen(true)}
					>
						Export existing derived private key
					</Button>
				)}
				{exportOpen && canExport && address && (
					<ExportKeyModal key={address} address={address} onClose={() => setExportOpen(false)} />
				)}
			</section>
		</main>
	);
}
