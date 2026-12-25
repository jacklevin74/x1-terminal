import { Tabs, TabsList, TabsTrigger } from "@hypeterminal/ui";
import { t } from "@lingui/core/macro";
import { useState } from "react";
import { UI_TEXT } from "@/config/ui-text";
import { cn } from "@/lib/cn";
import { ChartPanel } from "../chart/chart-panel";
import { MobileBookView } from "./mobile-book-view";

const ORDERBOOK_TEXT = UI_TEXT.ORDERBOOK;

type View = "chart" | "book" | "trades";

interface Props {
	className?: string;
}

export function MobileMarketPanel({ className }: Props) {
	const [view, setView] = useState<View>("chart");

	return (
		<div className={cn("flex min-h-0 flex-col bg-surface", className)}>
			<div className="flex h-10 shrink-0 items-stretch border-b border-stroke-weak px-3">
				<Tabs value={view} onValueChange={(value) => setView(value as View)} variant="underline" className="h-full">
					<TabsList className="h-full border-b-0">
						<TabsTrigger value="chart" className="h-full py-0">{t`Chart`}</TabsTrigger>
						<TabsTrigger value="book" className="h-full py-0">
							{ORDERBOOK_TEXT.BOOK_LABEL}
						</TabsTrigger>
						<TabsTrigger value="trades" className="h-full py-0">
							{ORDERBOOK_TEXT.TRADES_LABEL}
						</TabsTrigger>
					</TabsList>
				</Tabs>
			</div>
			<div className="flex-1 min-h-0 flex flex-col">
				{view === "chart" ? <ChartPanel yAxisInside /> : <MobileBookView view={view} />}
			</div>
		</div>
	);
}
