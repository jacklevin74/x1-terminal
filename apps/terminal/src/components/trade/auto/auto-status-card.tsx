import { CaretRightIcon, SpinnerGapIcon } from "@phosphor-icons/react";
import type { ReactNode } from "react";
import { cn } from "@/lib/cn";
import { AutoIconStack } from "./auto-icon-stack";

interface Props {
	on: boolean;
	title: string;
	subtitle: string;
	equity: string;
	markets?: string[];
	actionLabel?: string;
	busy?: boolean;
	disabled?: boolean;
	onToggle?: () => void;
	onMarkets?: () => void;
	className?: string;
}

function Label({ children }: { children: ReactNode }) {
	return <span className="text-2xs tracking-micro text-fg-muted uppercase">{children}</span>;
}

export function AutoStatusCard({
	on,
	title,
	subtitle,
	equity,
	markets,
	actionLabel,
	busy,
	disabled,
	onToggle,
	onMarkets,
	className,
}: Props) {
	return (
		<div className={cn("flex flex-col border-b border-stroke-weak", className)}>
			<div className="grid grid-cols-2 gap-3 px-3 py-3">
				<div className="flex min-w-0 flex-col gap-1">
					<Label>Status</Label>
					<span className={cn("text-sm font-medium", on && "text-market-up")}>{title}</span>
					<span className="truncate text-2xs text-fg-muted tabular-nums">{subtitle}</span>
				</div>
				<div className="flex min-w-0 flex-col gap-1">
					<Label>Account equity</Label>
					<span className="text-sm font-medium tabular-nums">{equity}</span>
					{onToggle && (
						<button
							type="button"
							onClick={onToggle}
							disabled={disabled || busy}
							className="inline-flex items-center gap-1 self-start text-2xs text-fg-secondary hover:text-fg disabled:opacity-50"
						>
							{busy && <SpinnerGapIcon className="size-3 animate-spin" />}
							{actionLabel}
						</button>
					)}
				</div>
			</div>
			{onMarkets && markets && (
				<button
					type="button"
					onClick={onMarkets}
					className="flex items-center gap-3 border-t border-stroke-weak px-3 py-3 text-left transition-colors hover:bg-control"
				>
					<AutoIconStack coins={markets} max={5} />
					<span className="flex-1 text-xs text-fg-secondary">
						{on ? "Trading " : ""}
						<span className="text-fg">{markets.length} markets</span>
						{on ? "" : " selected"}
					</span>
					<CaretRightIcon weight="bold" className="size-3 text-fg-muted" />
				</button>
			)}
		</div>
	);
}
