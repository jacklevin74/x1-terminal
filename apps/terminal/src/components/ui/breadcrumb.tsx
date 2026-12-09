import { CaretRightIcon } from "@phosphor-icons/react";
import { Link } from "@tanstack/react-router";
import { cn } from "@/lib/cn";

const PARENT_CLASS =
	"shrink-0 text-fg-muted transition-colors hover:text-fg focus-visible:outline-2 focus-visible:outline-stroke-focus";

interface Props {
	parent: string;
	current: string;
	to?: string;
	onBack?: () => void;
	className?: string;
}

export function Breadcrumb({ parent, current, to, onBack, className }: Props) {
	return (
		<nav aria-label="Breadcrumb" className={cn("flex min-w-0 items-center gap-1 text-sm", className)}>
			{to ? (
				<Link to={to} className={PARENT_CLASS}>
					{parent}
				</Link>
			) : (
				<button type="button" onClick={onBack} className={PARENT_CLASS}>
					{parent}
				</button>
			)}
			<CaretRightIcon aria-hidden="true" className="size-3.5 shrink-0 text-fg-disabled" />
			<span aria-current="page" className="truncate font-medium text-fg">
				{current}
			</span>
		</nav>
	);
}
