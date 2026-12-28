import { cn } from "@/lib/cn";

interface Props {
	className?: string;
}

export function RoundStatus({ className }: Props) {
	return (
		<div className={cn("flex items-center gap-3 text-xs", className)}>
			<span className="flex h-5 items-center rounded-4 bg-control px-2 text-fg">Preview</span>
			<span className="text-fg-muted">Sample data</span>
		</div>
	);
}
