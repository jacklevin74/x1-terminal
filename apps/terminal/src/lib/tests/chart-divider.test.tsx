// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { AnalysisSection } from "@/components/trade/layout/analysis-section";

vi.mock("wagmi", () => ({ useConnection: () => ({ isConnected: false }) }));
vi.mock("@/components/trade/layout/market-info", () => ({ MarketInfo: () => null }));
vi.mock("@/components/trade/positions/positions-panel", () => ({ PositionsPanel: () => null }));

it.each(["pointerup", "pointercancel", "lostpointercapture"])(
	"captures the divider drag and cleans up on %s",
	(end) => {
		vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
		const host = document.createElement("div");
		document.body.append(host);
		const root = createRoot(host);
		try {
			act(() => root.render(<AnalysisSection />));
			const handle = host.querySelector<HTMLElement>('[role="separator"]');
			if (!handle) throw Error("Missing chart divider");
			const capture = vi.fn(),
				release = vi.fn();
			Object.assign(handle, {
				setPointerCapture: capture,
				releasePointerCapture: release,
				hasPointerCapture: () => end !== "lostpointercapture",
			});
			const send = (type: string, y: number, id = 7) =>
				act(() => {
					handle.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId: id, isPrimary: true, clientY: y }));
				});
			const height = () => Number(handle.getAttribute("aria-valuenow"));
			const initial = height();
			send("pointerdown", 100);
			expect(capture).toHaveBeenCalledWith(7);
			send("pointermove", 130, 8);
			expect(height()).toBe(initial);
			send("pointermove", 140);
			expect(height()).toBe(initial + 40);
			send(end, 140);
			if (end === "lostpointercapture") expect(release).not.toHaveBeenCalled();
			else expect(release).toHaveBeenCalledWith(7);
			send("pointermove", 200);
			expect(height()).toBe(initial + 40);
			expect(document.documentElement.style.cursor).toBe("");
			expect(document.body.style.userSelect).toBe("");
		} finally {
			act(() => root.unmount());
			host.remove();
			vi.unstubAllGlobals();
		}
	},
);
