import { Button, ButtonIcon, Checkbox, Slider } from "@hypeterminal/ui";
import { t as translate } from "@lingui/core/macro";
import { useLingui } from "@lingui/react/macro";
import { PencilIcon, SpinnerGapIcon, XIcon } from "@phosphor-icons/react";
import { type ChangeEvent, useEffect, useState } from "react";
import { useConnection, useSwitchChain, useWalletClient } from "wagmi";
import { InfoRow, InfoRowGroup } from "@/components/ui/info-row";
import { NumberInput } from "@/components/ui/number-input";
import { PriceInput } from "@/components/ui/price-input";
import { FALLBACK_VALUE_PLACEHOLDER } from "@/config/app";
import { ARBITRUM_CHAIN_ID } from "@/config/contracts";
import { get24hChange, getPositionDex } from "@/domain/market";
import { getLiquidationInfo } from "@/domain/trade/order/metrics";
import { getBookSizeInput, getSliderValue } from "@/domain/trade/order/size";
import { getMidPx, useDefaultLimitPrice } from "@/hooks/trade/use-default-limit-price";
import { useFeeRates } from "@/hooks/trade/use-fee-rates";
import { useOrderEntryData } from "@/hooks/trade/use-order-entry-data";
import { useOrderSubmit } from "@/hooks/trade/use-order-submit";
import { useTradeMode } from "@/hooks/use-trade-mode";
import { cn } from "@/lib/cn";
import { formatPrice, formatToken, formatUSD } from "@/lib/format";
import { useAgentRegistration, useAgentWallet, useSelectedMarketInfo, useUserPositions } from "@/lib/hyperliquid";
import type { MarginMode } from "@/lib/trade/margin-mode";
import { formatDecimalFloor, toNumberOrZero } from "@/lib/trade/numbers";
import {
	canUseTpSl as canUseTpSlForOrder,
	isAdvancedOrderType,
	isTakerOrderType,
	usesLimitPrice as usesLimitPriceForOrder,
} from "@/lib/trade/order-types";
import { getMarketPriceDecimals } from "@/lib/trade/price-decimals";
import type { ButtonContent, Side, SizeMode } from "@/lib/trade/types";
import { perpInput, spotInput, useOrderValidation } from "@/lib/trade/use-order-validation";
import { getValueColorClass } from "@/lib/ui/value-color";
import { useExchangeScope } from "@/providers/exchange-scope";
import { useDepositModalActions, useSettingsDialogActions } from "@/stores/use-global-modal-store";
import { useMarketOrderSlippageBps, useMarketOrderSlippagePercent } from "@/stores/use-global-settings-store";
import { useMarketActions } from "@/stores/use-market-store";
import { useOrderEntryActions, useOrderSide, useOrderType } from "@/stores/use-order-entry-store";
import { getOrderbookActionsStore, useSelectedPrice } from "@/stores/use-orderbook-actions-store";
import { AutoMarketWarning } from "../auto/auto-market-warning";
import { AutoTradePanel } from "../auto/auto-trade-panel";
import { TradeModeSwitch } from "../auto/trade-mode-switch";
import { TokenSelector } from "../chart/token-selector";
import { WalletModal } from "../components/wallet-modal";
import { EstimatedSlippage } from "../tradebox/estimated-slippage";
import { MarginModeModal } from "../tradebox/margin-mode-modal";
import { OrderToast } from "../tradebox/order-toast";
import { TradeHeader } from "../tradebox/trade-header";
import { TradePanel } from "../tradebox/trade-panel";

interface Props {
	className?: string;
	onClose?: () => void;
}

export function MobileTradeView({ className, onClose }: Props) {
	const { t } = useLingui();
	const mode = useTradeMode();
	const { address, isConnected } = useConnection();
	const { data: walletClient, isLoading: isWalletLoading, error: walletClientError } = useWalletClient();
	const { switchChain, isPending: isSwitchingChain } = useSwitchChain();

	const needsChainSwitch = !!walletClientError && walletClientError.message.includes("does not match");

	const { data: market } = useSelectedMarketInfo();
	const { scope } = useExchangeScope();
	const { setSelectedMarket } = useMarketActions();

	function handleMarketChange(marketName: string) {
		setSelectedMarket(scope, marketName);
	}

	const { isReady: isAgentApproved } = useAgentWallet();
	const { status: registerStatus } = useAgentRegistration();

	const canApprove = !!walletClient && !!address;
	const isRegistering =
		registerStatus === "approving_fee" || registerStatus === "approving_agent" || registerStatus === "verifying";

	const slippageBps = useMarketOrderSlippageBps();
	const slippagePercent = useMarketOrderSlippagePercent();

	const selectedPrice = useSelectedPrice();

	const orderType = useOrderType();
	const side = useOrderSide();
	const { setOrderType, setSide } = useOrderEntryActions();
	const [sizeInput, setSizeInput] = useState("");
	const [sizeMode, setSizeMode] = useState<SizeMode>("quote");
	const [limitPriceInput, setLimitPriceInput] = useState("");
	const [reduceOnly, setReduceOnly] = useState(false);
	const [tpSlEnabled, setTpSlEnabled] = useState(false);
	const [isDraggingSlider, setIsDraggingSlider] = useState(false);
	const [dragSliderValue, setDragSliderValue] = useState(0);
	const [approvalError, setApprovalError] = useState<string | null>(null);
	const [percentInput, setPercentInput] = useState<string | null>(null);

	const canUseTpSl = canUseTpSlForOrder(orderType);

	const [walletModalOpen, setWalletModalOpen] = useState(false);
	const [showMarginDialog, setShowMarginDialog] = useState(false);
	const { open: openDepositModal } = useDepositModalActions();
	const { open: openSettingsDialog } = useSettingsDialogActions();

	const { handleSubmit: submitOrder, isSubmitting } = useOrderSubmit();

	const usesLimitPrice = usesLimitPriceForOrder(orderType);
	useDefaultLimitPrice({
		form: "mobile",
		marketName: market?.name,
		midPx: getMidPx(market),
		szDecimals: market?.szDecimals,
		active: usesLimitPrice,
		value: limitPriceInput,
		setValue: setLimitPriceInput,
	});
	const isMarketExecution = orderType === "market" || isTakerOrderType(orderType);
	const markPx = toNumberOrZero(market?.markPx);

	const {
		isSpotMarket,
		isReducing,
		baseToken,
		quoteToken,
		capabilities,
		szDecimals,
		availableBalance,
		availableBalanceToken,
		spotBalance,
		maxSize,
		sizeValue,
		orderValue,
		sideLabels,
		getSizeForPercent,
		convertSizeForModeToggle,
		leverage,
		marginMode,
		hasPosition,
		currentLeverage,
		pendingLeverage,
		maxLeverage,
		setPendingLeverage,
		resetPendingLeverage,
		applyMarginAndLeverage,
		isSwitchingMode,
		switchModeError,
	} = useOrderEntryData({ market, side, markPx, sizeMode, sizeInput, reduceOnly });

	useEffect(() => {
		if (selectedPrice !== null) {
			setOrderType("limit");
			setLimitPriceInput(String(selectedPrice));
			const { selectedSize } = getOrderbookActionsStore();
			if (selectedSize !== null) {
				setSizeInput(getBookSizeInput({ size: selectedSize, maxSize, sizeMode, conversionPrice: markPx, szDecimals }));
			}
			getOrderbookActionsStore().actions.clearSelectedPrice();
		}
	}, [selectedPrice, setOrderType, maxSize, sizeMode, markPx, szDecimals]);
	const price = isMarketExecution ? markPx : toNumberOrZero(limitPriceInput);
	const { getPosition } = useUserPositions();
	const positionSize = toNumberOrZero(market ? getPosition(market.name, getPositionDex(market))?.szi : null);
	const { takerRate, makerRate } = useFeeRates(market?.kind);
	const feeRate = isMarketExecution ? takerRate : makerRate;
	const estimatedFee = orderValue * feeRate;
	const marginRequired = !isReducing && capabilities.isLeveraged && leverage > 0 ? orderValue / leverage : 0;

	const liqPrice =
		!isReducing && capabilities.isLeveraged ? getLiquidationInfo({ price, sizeValue, leverage, side }).liqPrice : null;

	const baseInput = {
		isConnected,
		isWalletLoading,
		availableBalance,
		hasMarket: !!market,
		hasAssetIndex: typeof market?.assetId === "number",
		needsAgentApproval: !isAgentApproved,
		isReadyToTrade: isAgentApproved,
		price,
		sizeValue,
		orderValue,
		side,
		usesLimitPrice,
	};

	const validation = useOrderValidation(
		isSpotMarket
			? spotInput(baseInput, {
					baseAvailable: spotBalance.baseAvailable,
					quoteAvailable: spotBalance.quoteAvailable,
					baseToken,
					quoteToken,
				})
			: perpInput(baseInput, {
					orderType,
					reduceOnly: isReducing,
					markPx,
					maxSize,
					usesTriggerPrice: false,
					triggerPriceNum: null,
					stopOrder: false,
					takeProfitOrder: false,
					scaleOrder: false,
					twapOrder: false,
					scaleStartPriceNum: null,
					scaleEndPriceNum: null,
					scaleLevelsNum: null,
					twapMinutesNum: null,
					tpSlEnabled: false,
					canUseTpSl: false,
					tpPriceNum: null,
					slPriceNum: null,
					tpInvalid: false,
					slInvalid: false,
				}),
	);

	function applySizeFromPercent(pct: number) {
		if (maxSize <= 0) return;
		setSizeInput(getSizeForPercent(pct));
	}

	function handleSizeModeToggle() {
		const newMode = sizeMode === "base" ? "quote" : "base";
		const convertedSize = convertSizeForModeToggle();
		setSizeMode(newMode);
		if (convertedSize) setSizeInput(convertedSize);
	}

	function handleSwitchChain() {
		switchChain({ chainId: ARBITRUM_CHAIN_ID });
	}

	async function handleApprove() {
		if (isRegistering) return;
		setApprovalError(null);
		try {
			window.dispatchEvent(new Event("x1:setup"));
		} catch (error) {
			setApprovalError(error instanceof Error ? error.message : t`Failed to enable trading`);
		}
	}

	async function handleSubmit() {
		if (!isAgentApproved) {
			await handleApprove();
			return;
		}
		if (isAdvancedOrderType(orderType) || !validation.canSubmit || isSubmitting) return;
		if (!market || !baseToken || typeof market.assetId !== "number") return;

		const succeeded = await submitOrder({
			market: { assetId: market.assetId, szDecimals: market.szDecimals },
			baseToken,
			side,
			orderType,
			sizeValue,
			price,
			markPx,
			slippageBps,
			reduceOnly,
			tif: "Gtc",
			limitPriceInput,
			triggerPriceInput: "",
			scaleStartPriceInput: "",
			scaleEndPriceInput: "",
			scaleLevelsNum: null,
			twapMinutesNum: null,
			twapRandomize: false,
			tpSlEnabled: false,
			canUseTpSl: false,
			tpPriceNum: null,
			slPriceNum: null,
			twapOrder: false,
			scaleOrder: false,
			triggerOrder: false,
		});

		if (succeeded) {
			setSizeInput("");
			setLimitPriceInput("");
		}
	}

	const sliderValue = isDraggingSlider ? dragSliderValue : getSliderValue(sizeValue, maxSize);
	const percentDisplay = percentInput ?? formatPercentValue(sliderValue);

	function handlePercentInputChange(value: string) {
		setPercentInput(value);
		const pct = Number(value);
		if (value === "" || Number.isNaN(pct)) return;
		applySizeFromPercent(Math.min(100, Math.max(0, pct)));
	}

	const buttonContent = getMobileOrderButtonContent({
		reduceOnly: isReducing,
		isConnected,
		needsChainSwitch,
		isSwitchingChain,
		availableBalance,
		needsApproval: validation.needsApproval,
		canSubmit: validation.canSubmit,
		isRegistering,
		canApprove,
		isSubmitting,
		side,
		sideLabel: sideLabels[side],
		onConnect: () => setWalletModalOpen(true),
		onSwitchChain: handleSwitchChain,
		onDeposit: () => openDepositModal("deposit"),
		onApprove: handleApprove,
		onSubmit: handleSubmit,
	});

	const isFormDisabled = !isConnected || (!isReducing && availableBalance <= 0);
	const isSliderDisabled = isFormDisabled || maxSize <= 0;
	const sizeUnit = (sizeMode === "base" ? baseToken : quoteToken) || FALLBACK_VALUE_PLACEHOLDER;

	function formatAvailableBalance(): string {
		const decimals = isReducing || (isSpotMarket && side === "sell") ? szDecimals : 2;
		return formatToken(isConnected ? availableBalance : 0, decimals);
	}

	const priceDecimals = getMarketPriceDecimals(markPx, market?.szDecimals, isSpotMarket);
	const change24h = get24hChange(market?.prevDayPx, market?.markPx);
	const priceColorClass = change24h !== null ? getValueColorClass(change24h) : "text-fg";

	return (
		<div className={cn("flex flex-col min-h-0 bg-canvas", className)}>
			<MarginModeModal
				open={showMarginDialog}
				onOpenChange={(open) => {
					if (!open) resetPendingLeverage();
					setShowMarginDialog(open);
				}}
				currentMode={marginMode}
				currentLeverage={currentLeverage}
				pendingLeverage={pendingLeverage}
				maxLeverage={maxLeverage}
				onPendingLeverageChange={setPendingLeverage}
				hasPosition={hasPosition}
				isOnlyIsolated={capabilities.isOnlyIsolated}
				isUpdating={isSwitchingMode}
				updateError={switchModeError}
				showLeverage={capabilities.isLeveraged}
				onApply={async (mode: MarginMode, lev: number) => applyMarginAndLeverage(mode, lev)}
			/>
			<div className="shrink-0 h-12 pl-3 pr-1 flex items-center gap-3 border-b border-stroke-weak bg-canvas">
				<TokenSelector selectedMarket={market} onValueChange={handleMarketChange} />
				<div className="ml-auto text-right">
					<div className={cn("text-base font-medium tabular-nums", priceColorClass)}>
						{formatPrice(markPx || null, { decimals: priceDecimals, trimZeros: false })}
					</div>
					{typeof change24h === "number" && (
						<div className={cn("text-xs tabular-nums", getValueColorClass(change24h))}>
							{change24h >= 0 ? "+" : ""}
							{change24h.toFixed(2)}%
						</div>
					)}
				</div>
				{onClose && (
					<ButtonIcon variant="ghost" intent="neutral" size="sm" aria-label={t`Close`} onClick={onClose}>
						<XIcon className="size-4" />
					</ButtonIcon>
				)}
			</div>
			<TradeModeSwitch mode={mode} />
			{mode === "auto" ? (
				<div className="flex-1 min-h-0 overflow-y-auto bg-canvas">
					<AutoTradePanel />
				</div>
			) : isAdvancedOrderType(orderType) ? (
				<div className="flex-1 min-h-0 overflow-y-auto bg-canvas">
					<TradePanel key={market?.name} />
				</div>
			) : (
				<>
					<div className="flex-1 min-h-0 overflow-y-auto bg-canvas">
						<TradeHeader
							orderType={orderType}
							side={side}
							sideLabels={sideLabels}
							marketKind={market?.kind}
							onOrderTypeChange={setOrderType}
							onSideChange={setSide}
							marginMode={marginMode}
							leverage={leverage}
							onMarginLeverageClick={() => setShowMarginDialog(true)}
							isLeveraged={capabilities.isLeveraged}
							insetClassName="px-3"
						/>
						<div className="px-3 py-3 flex flex-col gap-3">
							<InfoRow
								label={isReducing ? t`Reducible` : t`Available to Trade`}
								value={
									<>
										{formatAvailableBalance()}
										<span className="ml-1 text-fg-muted">{availableBalanceToken}</span>
									</>
								}
							/>

							{capabilities.isLeveraged && (
								<InfoRow
									className="-mt-3"
									label={t`Current Position`}
									value={`${positionSize > 0 ? "+" : ""}${formatDecimalFloor(positionSize, market?.szDecimals ?? 0)} ${baseToken}`}
									valueClassName={positionSize === 0 ? "text-fg-muted" : getValueColorClass(positionSize)}
								/>
							)}

							<NumberInput
								inlineLabel={t`Size`}
								inputMode="decimal"
								placeholder="0.00"
								value={sizeInput}
								onChange={(e: ChangeEvent<HTMLInputElement>) => setSizeInput(e.target.value)}
								suffix={sizeUnit}
								onSuffixClick={isFormDisabled ? undefined : handleSizeModeToggle}
								suffixAriaLabel={t`Switch size unit`}
								disabled={isFormDisabled}
							/>

							<div className="flex min-w-0 items-center gap-3">
								<Slider
									className="min-w-0 flex-1"
									thumbSize="lg"
									value={[sliderValue]}
									onValueChange={(v) => {
										const val = Array.isArray(v) ? v[0] : v;
										setIsDraggingSlider(true);
										setDragSliderValue(val);
									}}
									onValueCommitted={(v) => {
										const val = Array.isArray(v) ? v[0] : v;
										setIsDraggingSlider(false);
										applySizeFromPercent(val);
									}}
									max={100}
									step={0.1}
									tone={side === "buy" ? "up" : "down"}
									disabled={isSliderDisabled}
									aria-label={t`Size percentage`}
								/>
								<NumberInput
									className="w-20 shrink-0"
									placeholder="0"
									value={percentDisplay}
									onChange={(e: ChangeEvent<HTMLInputElement>) => handlePercentInputChange(e.target.value)}
									onBlur={() => setPercentInput(null)}
									maxAllowedDecimals={1}
									min={0}
									max={100}
									suffix="%"
									aria-label={t`Size percentage`}
									disabled={isSliderDisabled}
								/>
							</div>

							{usesLimitPrice && (
								<PriceInput
									inlineLabel={t`Limit Price`}
									inputMode="decimal"
									placeholder="0.00"
									value={limitPriceInput}
									onChange={(e: ChangeEvent<HTMLInputElement>) => setLimitPriceInput(e.target.value)}
									onMidClick={setLimitPriceInput}
									midPrice={getMidPx(market)}
									szDecimals={market?.szDecimals}
									disabled={isFormDisabled}
								/>
							)}

							{(capabilities.hasReduceOnly || (capabilities.hasTpSl && canUseTpSl)) && (
								<div className="flex min-h-8 items-center gap-4">
									{capabilities.hasReduceOnly && (
										<Checkbox
											checked={reduceOnly}
											onCheckedChange={(checked: boolean | "indeterminate") => setReduceOnly(checked === true)}
											disabled={!isConnected}
											label={t`Reduce Only`}
										/>
									)}
									{capabilities.hasTpSl && canUseTpSl && (
										<Checkbox
											checked={tpSlEnabled}
											onCheckedChange={(checked: boolean | "indeterminate") => setTpSlEnabled(checked === true)}
											disabled={isFormDisabled}
											label={t`TP/SL`}
										/>
									)}
								</div>
							)}

							<InfoRowGroup className="border-t border-stroke-weak pt-2">
								{capabilities.isLeveraged && (
									<InfoRow
										label={t`Liquidation Price`}
										value={
											liqPrice ? formatPrice(liqPrice, { szDecimals: market?.szDecimals }) : FALLBACK_VALUE_PLACEHOLDER
										}
										valueClassName={liqPrice ? "text-market-down" : undefined}
									/>
								)}
								<InfoRow
									label={t`Order Value`}
									value={orderValue > 0 ? formatUSD(orderValue, { compact: false }) : FALLBACK_VALUE_PLACEHOLDER}
								/>
								{capabilities.isLeveraged && (
									<InfoRow
										label={t`Margin Required`}
										value={
											marginRequired > 0 ? formatUSD(marginRequired, { compact: false }) : FALLBACK_VALUE_PLACEHOLDER
										}
									/>
								)}
								<InfoRow
									label={t`Slippage`}
									value={
										<button
											type="button"
											onClick={openSettingsDialog}
											aria-label={t`Edit slippage`}
											className="relative -mr-1 inline-flex h-6 cursor-pointer items-center gap-1 rounded-8 px-1 before:absolute before:-inset-y-1 max-md:before:-inset-y-2 before:inset-x-0 before:content-[''] text-fg transition-colors duration-150 hover:text-fg-secondary motion-reduce:transition-none"
										>
											<span className="tabular-nums">
												<EstimatedSlippage coin={market?.name ?? ""} side={side} size={sizeValue} />
												{t`Max ${slippagePercent}%`}
											</span>
											<PencilIcon className="size-3 text-fg-muted" />
										</button>
									}
								/>
								<InfoRow
									label={t`Est. Fee`}
									value={orderValue > 0 ? formatUSD(estimatedFee) : FALLBACK_VALUE_PLACEHOLDER}
								/>
								<InfoRow
									label={t`Taker / Maker Fee`}
									value={`${(takerRate * 100).toFixed(4)}% / ${(makerRate * 100).toFixed(4)}%`}
								/>
							</InfoRowGroup>
						</div>
					</div>

					<div className="shrink-0 px-3 pt-2 pb-2 border-t border-stroke-weak bg-canvas">
						{approvalError && <p className="text-xs text-market-down mb-2">{approvalError}</p>}
						<AutoMarketWarning
							className="mb-2"
							coin={market?.name}
							label={market?.shortName ?? market?.name ?? ""}
							isPerp={!!market && market.kind !== "spot"}
						/>
						<Button
							variant="filled"
							size="lg"
							onClick={buttonContent.action}
							disabled={buttonContent.disabled}
							intent={getCtaIntent(buttonContent.variant)}
							className="w-full"
							iconLeft={
								isSubmitting || isRegistering ? (
									<SpinnerGapIcon className="size-4 animate-spin motion-reduce:animate-none" />
								) : undefined
							}
						>
							{buttonContent.text}
						</Button>
					</div>
				</>
			)}

			<WalletModal open={walletModalOpen} onOpenChange={setWalletModalOpen} />
			{!isAdvancedOrderType(orderType) && <OrderToast />}
		</div>
	);
}

function getCtaIntent(variant: ButtonContent["variant"]): "brand" | "up" | "down" {
	if (variant === "buy") return "up";
	if (variant === "sell") return "down";
	return "brand";
}

function formatPercentValue(value: number): string {
	if (value <= 0) return "";
	return String(Math.round(value));
}

interface MobileButtonContentInput {
	reduceOnly?: boolean;
	isConnected: boolean;
	needsChainSwitch: boolean;
	isSwitchingChain: boolean;
	availableBalance: number;
	needsApproval: boolean;
	canSubmit: boolean;
	isRegistering: boolean;
	canApprove: boolean;
	isSubmitting: boolean;
	side: Side;
	sideLabel: string;
	onConnect: () => void;
	onSwitchChain: () => void;
	onDeposit: () => void;
	onApprove: () => void;
	onSubmit: () => void;
}

function getMobileOrderButtonContent(input: MobileButtonContentInput): ButtonContent {
	if (!input.isConnected) {
		return {
			text: translate`Connect Wallet`,
			action: input.onConnect,
			disabled: false,
			variant: "cyan",
		};
	}
	if (input.needsChainSwitch) {
		return {
			text: input.isSwitchingChain ? translate`Switching...` : translate`Switch to Arbitrum`,
			action: input.onSwitchChain,
			disabled: input.isSwitchingChain,
			variant: "cyan",
		};
	}
	if (input.availableBalance <= 0 && !input.reduceOnly) {
		return {
			text: translate`Deposit`,
			action: input.onDeposit,
			disabled: false,
			variant: "cyan",
		};
	}
	if (input.needsApproval) {
		return {
			text: getApprovalButtonText(input.isRegistering, input.canApprove),
			action: input.onApprove,
			disabled: input.isRegistering,
			variant: "cyan",
		};
	}
	return {
		text: input.sideLabel,
		action: input.onSubmit,
		disabled: !input.canSubmit || input.isSubmitting,
		variant: input.side,
	};
}

function getApprovalButtonText(isRegistering: boolean, canApprove: boolean): string {
	if (isRegistering) return translate`Signing...`;
	if (!canApprove) return translate`Approve trading`;
	return translate`Enable Trading`;
}
