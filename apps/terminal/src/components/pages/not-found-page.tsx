import { buttonVariants } from "@hypeterminal/ui";
import { t } from "@lingui/core/macro";
import { Trans } from "@lingui/react/macro";
import { ApiShell } from "@/components/api-wallets/api-shell";
import { PROMPT_BLOCK_FILL, PROMPT_CHEVRON_PATH } from "@/lib/brand/x1-logo-paths";

export function NotFoundPage() {
	return (
		<ApiShell>
			<main className="flex min-h-[60dvh] items-center justify-center p-4">
				<style>{"@keyframes not-found-blink{0%,55%{opacity:1}56%,100%{opacity:0}}"}</style>
				<div className="flex flex-col items-center text-center">
					<h1 className="flex items-end gap-[0.22em] font-display text-[clamp(40px,8vw,104px)] leading-none tracking-tight text-fg">
						<svg viewBox="0 0 20.5 24" className="mb-[0.12em] h-[0.72em] shrink-0" aria-hidden="true">
							<path d={PROMPT_CHEVRON_PATH} className="fill-fg" />
						</svg>
						<span>
							<Trans>Page not found</Trans>
						</span>
						<span
							aria-hidden="true"
							className="mb-[0.12em] h-[0.17em] w-[0.3em] shrink-0 motion-safe:animate-[not-found-blink_1.1s_linear_infinite]"
							style={{ backgroundColor: PROMPT_BLOCK_FILL }}
						/>
					</h1>
					<p className="mt-6 text-base text-fg-muted md:text-lg">
						<Trans>This page does not exist or it moved.</Trans>
					</p>
					<a
						href="/"
						aria-label={t`Go to trading terminal`}
						className={`${buttonVariants({ variant: "filled", intent: "brand", size: "md" })} mt-8`}
					>
						<Trans>Go to trading terminal</Trans>
					</a>
				</div>
			</main>
		</ApiShell>
	);
}
