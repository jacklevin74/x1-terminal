import { CaretDownIcon } from "@phosphor-icons/react";
import type { ComponentProps } from "react";
import { cn } from "@/lib/cn";
import { apiField } from "./api-styles";

type Props = ComponentProps<"select">;

export function ApiSelect({ className, children, ...props }: Props) {
	return (
		<span className="relative block min-w-28">
			<select {...props} className={cn(apiField, "cursor-pointer appearance-none pr-9", className)}>
				{children}
			</select>
			<CaretDownIcon
				aria-hidden="true"
				className="pointer-events-none absolute top-1/2 right-3 size-3.5 -translate-y-1/2 text-fg-muted"
			/>
		</span>
	);
}
