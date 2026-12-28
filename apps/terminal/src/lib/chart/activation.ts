/** Refresh the visible chart on browser activation, without remounting it. */
export function onChartActivation(refresh: () => void): () => void {
	if (typeof window === "undefined" || typeof document === "undefined") return () => {};
	let lastActivation = -Infinity;
	const activate = () => {
		if (document.visibilityState === "hidden" || Date.now() - lastActivation < 1000) return;
		lastActivation = Date.now();
		refresh();
	};
	// Entering TradingView blurs the parent window even though the page
	// still has focus. Returning to a divider must not reset chart data.
	let insideFrame = false;
	const onBlur = () => {
		insideFrame = document.activeElement instanceof HTMLIFrameElement && document.hasFocus();
	};
	const onFocus = () => {
		const returningFromFrame = insideFrame && !(document.activeElement instanceof HTMLIFrameElement);
		insideFrame = false;
		if (returningFromFrame) return;
		activate();
	};
	const onVisibilityChange = () => {
		insideFrame = false;
		activate();
	};
	window.addEventListener("blur", onBlur);
	window.addEventListener("focus", onFocus);
	window.addEventListener("online", activate);
	window.addEventListener("pageshow", activate);
	document.addEventListener("visibilitychange", onVisibilityChange);
	return () => {
		window.removeEventListener("blur", onBlur);
		window.removeEventListener("focus", onFocus);
		window.removeEventListener("online", activate);
		window.removeEventListener("pageshow", activate);
		document.removeEventListener("visibilitychange", onVisibilityChange);
	};
}
