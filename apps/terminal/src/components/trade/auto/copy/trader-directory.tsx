import { Dropdown, Tabs, TabsList, TabsTrigger } from "@hypeterminal/ui";
import { CaretRightIcon, CheckIcon, MagnifyingGlassIcon } from "@phosphor-icons/react";
import { useState } from "react";
import { toast } from "sonner";
import { cn } from "@/lib/cn";
import {
	type DirTrader,
	isAddress,
	pastedTrader,
	pnlTone,
	queryDirectory,
	SORT_KEYS,
	SORT_LABEL,
	type SortKey,
	sortValue,
	tradesText,
	usd,
	WINDOW_LABEL,
	type Window,
} from "./data";
import { Identicon } from "./identicon";
import { Surface, SurfaceTitle } from "./surface";
import { TraderDetail } from "./trader-detail";
import { TwoPane } from "./two-pane";

const WINDOWS: Window[] = ["d7", "d30", "all"];
const WIDTH = "max-w-[960px]";

interface Props {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	pickedId: string | null;
	onPick: (t: DirTrader) => void;
}

export function TraderDirectory({ open, onOpenChange, pickedId, onPick }: Props) {
	return (
		<Surface open={open} onOpenChange={onOpenChange} width={WIDTH}>
			<header className="p-4 pr-14">
				<SurfaceTitle>Trader directory</SurfaceTitle>
			</header>
			<Browser
				pickedId={pickedId}
				onPick={(t) => {
					onPick(t);
					toast.success(`Selected ${t.name}.`);
				}}
			/>
		</Surface>
	);
}

function sortText(t: DirTrader, key: SortKey, window: Window) {
	if (key === "pnl") return usd(t.pnl[window], true);
	if (key === "trades") return tradesText(t);
	const v = sortValue(t, key, window);
	return v === null ? "n/a" : String(v);
}

function SortHeader({ sort, window, onWindow }: { sort: SortKey; window: Window; onWindow: (w: Window) => void }) {
	return (
		<div className="flex h-7 shrink-0 items-center justify-between pr-2 pl-4 text-2xs tracking-micro text-fg-muted uppercase">
			<span>Trader</span>
			{sort === "pnl" ? (
				<Dropdown
					size="sm"
					align="end"
					triggerVariant="minimal"
					triggerAriaLabel="PNL range"
					trigger={`PNL ${WINDOW_LABEL[window]}`}
					triggerClassName="text-fg-secondary"
					popupClassName="min-w-28"
					items={WINDOWS.map((w) => ({ label: WINDOW_LABEL[w], active: w === window, onSelect: () => onWindow(w) }))}
				/>
			) : (
				<span className="pr-2">{SORT_LABEL[sort]}</span>
			)}
		</div>
	);
}

function Browser({ pickedId, onPick }: { pickedId: string | null; onPick: (t: DirTrader) => void }) {
	const [sort, setSort] = useState<SortKey>("consistency");
	const [window, setWindow] = useState<Window>("d30");
	const [text, setText] = useState("");
	const [focusId, setFocusId] = useState<string | null>(null);
	const [pushed, setPushed] = useState(false);
	const list = isAddress(text) ? [pastedTrader(text)] : queryDirectory({ sort, window, text });
	const focus = list.find((t) => t.id === (focusId ?? pickedId)) ?? list.find((t) => t.inPool) ?? list[0];

	return (
		<TwoPane
			pushed={pushed}
			current={focus?.name ?? ""}
			onBack={() => setPushed(false)}
			listClassName="w-[340px] shrink-0"
			detailClassName="flex-1"
			list={
				<>
					<label className="flex h-10 shrink-0 items-center gap-2 border-b border-stroke-weak px-4">
						<MagnifyingGlassIcon className="size-4 text-fg-muted" />
						<input
							value={text}
							onChange={(e) => setText(e.target.value)}
							placeholder="Search or paste an address"
							className="min-w-0 flex-1 bg-transparent text-xs outline-none placeholder:text-fg-muted"
						/>
					</label>
					<div className="flex h-9 shrink-0 items-stretch overflow-x-auto border-b border-stroke-weak px-4">
						<Tabs value={sort} onValueChange={(v) => setSort(v as SortKey)} variant="underline" className="h-full">
							<TabsList className="h-full border-b-0">
								{SORT_KEYS.map((k) => (
									<TabsTrigger key={k} value={k} className="h-full px-2 py-0">
										{SORT_LABEL[k]}
									</TabsTrigger>
								))}
							</TabsList>
						</Tabs>
					</div>
					<SortHeader sort={sort} window={window} onWindow={setWindow} />
					<div className="min-h-0 flex-1 overflow-y-auto">
						{list.map((t, i) => (
							<button
								key={t.id}
								type="button"
								onClick={() => {
									setFocusId(t.id);
									setPushed(true);
								}}
								className={cn(
									"relative flex h-12 w-full items-center gap-2.5 border-b border-stroke-faint px-4 text-left text-xs transition-colors",
									focus?.id === t.id ? "bg-band" : "hover:bg-band",
								)}
							>
								{focus?.id === t.id && <span aria-hidden="true" className="absolute inset-y-0 left-0 w-0.5 bg-fg" />}
								<span className="w-5 text-2xs text-fg-muted tabular-nums">{i + 1}</span>
								<Identicon id={t.id} className="size-6" />
								<span className={cn("min-w-0 flex-1 truncate", focus?.id === t.id && "font-medium")}>{t.name}</span>
								{pickedId === t.id && <CheckIcon weight="bold" className="size-3.5 text-fg-muted" />}
								<span className={cn("tabular-nums", sort === "pnl" && pnlTone(t.pnl[window]))}>
									{sortText(t, sort, window)}
								</span>
								<CaretRightIcon className="hidden size-3 text-fg-muted @max-3xl:block" />
							</button>
						))}
						{!list.length && <p className="py-10 text-center text-xs text-fg-muted">No traders match.</p>}
					</div>
				</>
			}
			detail={
				focus && (
					<TraderDetail
						key={focus.id}
						t={focus}
						actionLabel={pickedId === focus.id ? "Selected" : "Copy this trader"}
						actionDisabled={pickedId === focus.id}
						onAction={() => onPick(focus)}
					/>
				)
			}
		/>
	);
}
