import type { ReactNode } from "react";
import { Breadcrumb } from "@/components/ui/breadcrumb";
import { cn } from "@/lib/cn";

interface Props {
	list: ReactNode;
	detail: ReactNode;
	pushed: boolean;
	current: string;
	onBack: () => void;
	listClassName: string;
	detailClassName: string;
}

export function TwoPane({ list, detail, pushed, current, onBack, listClassName, detailClassName }: Props) {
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
					<Breadcrumb
						parent="All traders"
						current={current}
						onBack={onBack}
						className="hidden h-9 shrink-0 px-4 @max-3xl:flex"
					/>
				)}
				{detail}
			</div>
		</div>
	);
}
