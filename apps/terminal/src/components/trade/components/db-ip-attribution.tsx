import { cn } from "@/lib/cn";

interface Props {
	className?: string;
}

export function DbIpAttribution({ className }: Props) {
	return (
		<a
			href="https://db-ip.com"
			target="_blank"
			rel="noopener noreferrer"
			className={cn("text-fg-muted transition-colors hover:text-fg", className)}
		>
			IP Geolocation by DB-IP
		</a>
	);
}
