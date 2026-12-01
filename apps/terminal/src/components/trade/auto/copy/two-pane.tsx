import { ArrowLeftIcon } from "@phosphor-icons/react";
import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

interface Props {
	list: ReactNode;
	detail: ReactNode;
	pushed: boolean;
	onBack: () => void;
	listClassName: string;
	detailClassName: string;
}

export function TwoPane({ list, detail, pushed, onBack, listClassName, detailClassName }: Props) {
	return (
		<div className="flex min-h-0 flex-1 border-t border-stroke-weak @max-3xl:flex-col">
			<div
				className={cn(
					"flex min-h-0 flex-col border-r border-stroke-weak @max-3xl:w-full @max-3xl:flex-1 @max-3xl:border-r-0",
					listClassName,
					pushed && "@max-3xl:hidden",
				)}
			>
				{list}
			</div>
			<div
				className={cn(
					"flex min-h-0 flex-col @max-3xl:w-full @max-3xl:flex-1",
					detailClassName,
					!pushed && "@max-3xl:hidden",
				)}
			>
				{pushed && (
					<button
						type="button"
						onClick={onBack}
						className="hidden h-9 shrink-0 items-center gap-1.5 self-start px-4 text-xs text-fg-muted hover:text-fg @max-3xl:flex"
					>
						<ArrowLeftIcon className="size-3.5" />
						All traders
					</button>
				)}
				{detail}
			</div>
		</div>
	);
}
