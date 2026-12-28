import { t } from "@lingui/core/macro";
import { toggleChartMarks, useChartMarksStore } from "@/stores/use-chart-marks-store";
import type { IChartingLibraryWidget } from "@/types/charting_library";

const MOBILE_MAX_WIDTH_PX = 767;

function iconSvg(shown: boolean): string {
	const slash = shown ? "" : '<line x1="3" y1="15" x2="15" y2="3" stroke="currentColor" stroke-width="1.5" />';
	return `<svg width="18" height="18" viewBox="0 0 18 18" fill="none" aria-hidden="true"><circle cx="9" cy="9" r="6.75" stroke="currentColor" stroke-width="1.5" /><text x="9" y="12.2" text-anchor="middle" font-size="8.5" font-weight="700" fill="currentColor">B</text>${slash}</svg>`;
}

/**
 * Adds the "Buys/Sells" toggle to the TradingView header. It shows or hides the
 * fill marks on the bars. Returns a function that stops the store subscription.
 */
export function mountMarksHeaderButton(widget: IChartingLibraryWidget): () => void {
	const button = widget.createButton({ align: "left", useTradingViewStyle: false });
	const compact = window.innerWidth <= MOBILE_MAX_WIDTH_PX;
	button.setAttribute("role", "switch");
	button.tabIndex = 0;
	button.style.cssText =
		"display:inline-flex;align-items:center;gap:6px;height:100%;padding:0 8px;font-size:12px;cursor:pointer;user-select:none;";

	function render(hidden: boolean) {
		const shown = !hidden;
		button.innerHTML = iconSvg(shown);
		if (!compact) button.append(t`Buys/Sells`);
		button.style.color = shown ? "var(--tv-fg)" : "var(--tv-muted-fg)";
		button.setAttribute("aria-checked", String(shown));
		button.setAttribute("aria-disabled", "false");
		button.setAttribute("aria-label", t`Buy and sell marks`);
		button.title = shown ? t`Hide buy and sell marks` : t`Show buy and sell marks`;
	}

	render(useChartMarksStore.getState().hidden);
	button.onclick = toggleChartMarks;
	button.onkeydown = (event) => {
		if (event.key !== "Enter" && event.key !== " ") return;
		event.preventDefault();
		toggleChartMarks();
	};
	return useChartMarksStore.subscribe((state) => render(state.hidden));
}
