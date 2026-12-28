import { Dropdown, Tabs, TabsList, TabsTrigger } from "@hypeterminal/ui";
import { useLingui } from "@lingui/react/macro";
import { CaretDownIcon, InfoIcon } from "@phosphor-icons/react";
import { ADVANCED_ORDER_TYPES, type OrderType, SPOT_ALLOWED_TYPES } from "@/config/trade";
import type { SideLabels } from "@/config/ui-text";
import { cn } from "@/lib/cn";
import type { MarketKind } from "@/lib/hyperliquid";
import type { MarginMode } from "@/lib/trade/margin-mode";
import {
	getAdvancedOrderLabel,
	getAdvancedOrderTypeLabel,
	getShortAdvancedOrderLabel,
	getTabsOrderType,
} from "@/lib/trade/order-types";
import type { Side } from "@/lib/trade/types";
import { SideToggle } from "./side-toggle";

interface Props {
	orderType: OrderType;
	side: Side;
	sideLabels: SideLabels;
	marketKind: MarketKind | undefined;
	onOrderTypeChange: (type: OrderType) => void;
	onSideChange: (side: Side) => void;
	marginMode?: MarginMode;
	leverage?: number;
	onMarginLeverageClick?: () => void;
	isLeveraged?: boolean;
	insetClassName?: string;
}

const moreTriggerClass =
	"relative h-full shrink-0 gap-1 whitespace-nowrap rounded-none bg-transparent px-3 text-fg-muted @max-[330px]/order-type:px-2 @max-[260px]/order-type:px-1.5 hover:bg-transparent hover:text-fg data-[popup-open]:text-fg focus-visible:outline-offset-2";
const moreActiveClass =
	"font-medium text-fg after:absolute after:inset-x-0 after:-bottom-px after:h-0.5 after:bg-fg after:content-['']";

export function TradeHeader({
	orderType,
	side,
	sideLabels,
	marketKind,
	onOrderTypeChange,
	onSideChange,
	marginMode,
	leverage,
	onMarginLeverageClick,
	isLeveraged,
	insetClassName,
}: Props) {
	const { t } = useLingui();
	const tabsOrderType = getTabsOrderType(orderType);
	const isAdvanced = tabsOrderType === "advanced";
	const moreLabel = getAdvancedOrderLabel(orderType, t`Pro`);
	const shortMoreLabel = getShortAdvancedOrderLabel(orderType, t`Pro`);

	const isSpot = marketKind === "spot";
	const advancedItems = ADVANCED_ORDER_TYPES.filter((type) => !isSpot || SPOT_ALLOWED_TYPES.includes(type)).map(
		(type) => ({
			label: getAdvancedOrderTypeLabel(type),
			active: orderType === type,
			onSelect: () => onOrderTypeChange(type),
		}),
	);
	const marginLabel = marginMode === "isolated" ? t`Isolated` : t`Cross`;

	function handleTabChange(value: unknown) {
		if (value === "market" || value === "limit") onOrderTypeChange(value);
	}

	return (
		<div className="flex min-w-0 flex-col">
			<div
				className={cn(
					"@container/order-type flex h-9 items-stretch border-b border-stroke-weak max-md:h-10",
					insetClassName,
				)}
			>
				<Tabs value={tabsOrderType} onValueChange={handleTabChange} variant="underline" className="h-full">
					<TabsList className={cn("h-full border-b-0")} hideIndicator={isAdvanced}>
						<TabsTrigger
							value="market"
							className="h-full py-0 @max-[330px]/order-type:px-2 @max-[260px]/order-type:px-1.5"
						>
							{t`Market`}
						</TabsTrigger>
						<TabsTrigger
							value="limit"
							className="h-full py-0 @max-[330px]/order-type:px-2 @max-[260px]/order-type:px-1.5"
						>
							{t`Limit`}
						</TabsTrigger>
					</TabsList>
				</Tabs>
				<Dropdown
					trigger={
						<>
							<span className="inline-grid whitespace-nowrap @max-[260px]/order-type:hidden">
								<span aria-hidden="true" className="invisible col-start-1 row-start-1 font-medium">
									{moreLabel}
								</span>
								<span className="col-start-1 row-start-1">{moreLabel}</span>
							</span>
							<span className="hidden whitespace-nowrap @max-[260px]/order-type:inline-grid">
								<span aria-hidden="true" className="invisible col-start-1 row-start-1 font-medium">
									{shortMoreLabel}
								</span>
								<span className="col-start-1 row-start-1">{shortMoreLabel}</span>
							</span>
						</>
					}
					items={advancedItems}
					popupClassName="max-h-[var(--available-height)] min-w-34 [&>[role=menuitem]:not([data-highlighted])]:text-fg-muted"
					groups={[
						{
							items: [
								{
									label: t`Learn More`,
									detail: <InfoIcon size={16} aria-hidden="true" className="text-fg" />,
									onSelect: () => window.open(`/learn/orders?type=${orderType}`, "_blank", "noopener,noreferrer"),
								},
							],
						},
					]}
					align="start"
					triggerVariant="minimal"
					triggerAriaLabel={t`Order type`}
					triggerClassName={cn(moreTriggerClass, isAdvanced && moreActiveClass)}
				/>
				{isLeveraged && (
					<button
						type="button"
						onClick={onMarginLeverageClick}
						aria-label={t`Margin mode and leverage`}
						className="my-auto ml-auto flex h-7 shrink-0 items-center gap-1.5 rounded-8 px-2 @max-[300px]/order-type:gap-1 @max-[300px]/order-type:px-1.5 text-xs text-fg-secondary tabular-nums transition-colors hover:bg-control hover:text-fg"
					>
						<span className="@max-[260px]/order-type:hidden">{marginLabel}</span>
						<span className="text-fg">{leverage ?? 1}x</span>
						<CaretDownIcon weight="bold" className="size-3 text-fg-muted @max-[300px]/order-type:hidden" />
					</button>
				)}
			</div>

			<div className={cn("flex min-w-0 flex-col gap-2 pt-3", insetClassName)}>
				<SideToggle side={side} onSideChange={onSideChange} labels={sideLabels} />
			</div>
		</div>
	);
}
