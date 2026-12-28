// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { onChartActivation } from "@/lib/chart/activation";

afterEach(() => {
	vi.restoreAllMocks();
	vi.useRealTimers();
});
it("ignores hidden events, combines focus and visibility, and removes every listener", () => {
	vi.useFakeTimers();
	const visibility = vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
	const refresh = vi.fn();
	const stop = onChartActivation(refresh);
	window.dispatchEvent(new Event("focus"));
	document.dispatchEvent(new Event("visibilitychange"));
	expect(refresh).not.toHaveBeenCalled();
	visibility.mockReturnValue("visible");
	document.dispatchEvent(new Event("visibilitychange"));
	window.dispatchEvent(new Event("focus"));
	expect(refresh).toHaveBeenCalledTimes(1);
	vi.advanceTimersByTime(1000);
	window.dispatchEvent(new Event("pageshow"));
	expect(refresh).toHaveBeenCalledTimes(2);
	vi.advanceTimersByTime(1000);
	window.dispatchEvent(new Event("online"));
	expect(refresh).toHaveBeenCalledTimes(3);
	stop();
	vi.advanceTimersByTime(1000);
	for (const name of ["focus", "online", "pageshow"]) window.dispatchEvent(new Event(name));
	document.dispatchEvent(new Event("visibilitychange"));
	expect(refresh).toHaveBeenCalledTimes(3);
});

it("does not reload when the resize handle takes focus from the chart iframe", () => {
	const frame = document.createElement("iframe");
	document.body.append(frame);
	const focus = vi.spyOn(document, "hasFocus").mockReturnValue(true);
	const active = vi.spyOn(document, "activeElement", "get").mockReturnValue(frame);
	const refresh = vi.fn();
	const stop = onChartActivation(refresh);
	try {
		window.dispatchEvent(new Event("blur"));
		active.mockReturnValue(document.body);
		window.dispatchEvent(new Event("focus"));
		expect(refresh).not.toHaveBeenCalled();
		focus.mockReturnValue(false);
		window.dispatchEvent(new Event("blur"));
		focus.mockReturnValue(true);
		window.dispatchEvent(new Event("focus"));
		expect(refresh).toHaveBeenCalledTimes(1);
	} finally {
		stop();
		frame.remove();
	}
});

it("refreshes after switching away while the chart iframe has focus", () => {
	vi.useFakeTimers();
	const frame = document.createElement("iframe");
	document.body.append(frame);
	const visible = vi.spyOn(document, "visibilityState", "get").mockReturnValue("visible");
	vi.spyOn(document, "hasFocus").mockReturnValue(true);
	const active = vi.spyOn(document, "activeElement", "get").mockReturnValue(frame);
	const refresh = vi.fn();
	const stop = onChartActivation(refresh);
	try {
		window.dispatchEvent(new Event("blur"));
		visible.mockReturnValue("hidden");
		document.dispatchEvent(new Event("visibilitychange"));
		visible.mockReturnValue("visible");
		document.dispatchEvent(new Event("visibilitychange"));
		expect(refresh).toHaveBeenCalledTimes(1);
		vi.advanceTimersByTime(1500);
		active.mockReturnValue(document.body);
		window.dispatchEvent(new Event("focus"));
		expect(refresh).toHaveBeenCalledTimes(2);
	} finally {
		stop();
		frame.remove();
	}
});
