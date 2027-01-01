import { cn } from "@/lib/cn";

interface Props {
	label: string;
	className?: string;
}

export function ChartStatus({ label, className }: Props) {
	return (
		<output
			className={cn(
				"absolute inset-0 z-10 flex items-center justify-center bg-canvas text-xs font-normal text-fg-muted",
				className,
			)}
		>
			{label}
		</output>
	);
}
