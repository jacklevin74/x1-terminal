import { Button, Slider } from "@hypeterminal/ui";
import { CaretRightIcon } from "@phosphor-icons/react";
import { type ReactNode, useState } from "react";
import { cn } from "@/lib/cn";
import {
	type AutoChoiceMode,
	FOLLOW_LEVERAGE_MAX,
	FOLLOW_LEVERAGE_MIN,
	setAutoLeverage,
	setAutoMembers,
	setAutoMode,
	setAutoTrader,
	useAutoChoiceStore,
} from "@/stores/use-auto-choice-store";
import { isDefault, membersOrDefault, onIds } from "./basket";
import { BasketEditor } from "./basket-editor";
import { basketMood, count, directory, LEVERAGE_MARKS, pastedTrader } from "./data";
import { Identicon } from "./identicon";
import { MemberStack } from "./member-stack";
import { MoodLine } from "./mood-line";
import { TraderDirectory } from "./trader-directory";

interface Props {
	onStart?: (mode: AutoChoiceMode) => void;
	startDisabled?: boolean;
	/** Status cells. They show above the start button. */
	status?: ReactNode;
}

export function AutoChoice({ onStart, startDisabled, status }: Props) {
	const mode = useAutoChoiceStore((s) => s.mode);
	const trader = useAutoChoiceStore((s) => s.trader);
	const leverage = useAutoChoiceStore((s) => s.leverage);
	const saved = useAutoChoiceStore((s) => s.members);
	const [dirOpen, setDirOpen] = useState(false);
	const [editorOpen, setEditorOpen] = useState(false);
	const picked = trader ? pastedTrader(trader) : null;
	const members = membersOrDefault(saved);
	const ids = onIds(members);
	const mood = basketMood(ids);

	return (
		<div className="-mx-3 -mt-4 flex flex-col">
			<div className="flex h-9 items-center gap-4 border-b border-stroke-weak px-3">
				{MODES.map((m) => (
					<button
						key={m.id}
						type="button"
						onClick={() => setAutoMode(m.id)}
						className={cn(
							"h-9 text-xs transition-colors",
							mode === m.id ? "font-medium text-fg" : "text-fg-muted hover:text-fg",
						)}
					>
						{m.label}
					</button>
				))}
			</div>

			<button
				type="button"
				onClick={() => (mode === "copy" ? setDirOpen(true) : setEditorOpen(true))}
				className="flex items-center gap-3 border-b border-stroke-weak px-3 py-3 text-left transition-colors hover:bg-control"
			>
				<span className="flex min-w-0 flex-1 flex-col gap-1">
					<Label>{mode === "copy" ? "Trader" : "Basket"}</Label>
					{mode === "basket" ? (
						<span className="flex items-center gap-2 text-sm">
							<MemberStack ids={ids} max={5} />
						</span>
					) : picked ? (
						<span className="flex items-center gap-2 text-sm font-medium">
							<Identicon id={picked.id} className="size-5" />
							<span className="truncate">{picked.name}</span>
						</span>
					) : (
						<span className="text-sm text-fg-secondary">Choose from {directory.length} or paste an address</span>
					)}
					{mode === "basket" && (
						<span className="text-2xs text-fg-muted">
							{count(ids.length)} traders, {isDefault(members) ? "default mood pool" : "edited basket"}
						</span>
					)}
					{mode === "copy" && picked && (
						<span className="truncate text-2xs text-fg-muted">
							Degen {picked.degen}, consistency {picked.consistency}
						</span>
					)}
				</span>
				<span className="text-xs text-fg-secondary">{mode === "basket" ? "Edit" : picked ? "Change" : null}</span>
				<CaretRightIcon weight="bold" className="size-3 shrink-0 text-fg-muted" />
			</button>

			{mode === "basket" && (
				<div className="border-b border-stroke-weak px-3 py-3">
					<MoodLine score={mood.score} counted={mood.counted} />
				</div>
			)}

			{mode === "copy" && picked && (
				<div className="flex flex-col gap-2 border-b border-stroke-weak px-3 py-3">
					<div className="flex items-center justify-between">
						<Label>Max leverage</Label>
						<span className="text-xs tabular-nums">{leverage}x</span>
					</div>
					<Slider
						value={leverage}
						onValueChange={(v) => setAutoLeverage(Array.isArray(v) ? v[0] : v)}
						min={FOLLOW_LEVERAGE_MIN}
						max={FOLLOW_LEVERAGE_MAX}
						step={1}
						marks={LEVERAGE_MARKS}
						onMarkSelect={setAutoLeverage}
					/>
				</div>
			)}

			{status}

			{onStart && (
				<div className="px-3 py-3">
					<Button
						variant="filled"
						intent="brand"
						size="lg"
						className="w-full"
						disabled={(mode === "copy" ? !picked : !ids.length) || startDisabled}
						onClick={() => onStart(mode)}
					>
						{mode === "basket" ? "Start basket" : picked ? "Start copy trading" : "Choose a trader first"}
					</Button>
				</div>
			)}

			<TraderDirectory
				open={dirOpen}
				onOpenChange={setDirOpen}
				pickedId={picked?.id ?? null}
				onPick={(t) => {
					setAutoTrader(t.id);
					setDirOpen(false);
				}}
			/>
			<BasketEditor
				open={editorOpen}
				onOpenChange={setEditorOpen}
				members={members}
				onChange={(next) => setAutoMembers(isDefault(next) ? null : next)}
			/>
		</div>
	);
}

const MODES: { id: AutoChoiceMode; label: string }[] = [
	{ id: "copy", label: "Copy 1 trader" },
	{ id: "basket", label: "Copy a basket" },
];

function Label({ children }: { children: ReactNode }) {
	return <span className="text-2xs tracking-micro text-fg-muted uppercase">{children}</span>;
}
