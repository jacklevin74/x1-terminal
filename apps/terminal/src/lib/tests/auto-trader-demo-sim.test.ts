import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { AUTO_TRADER_DEFAULTS } from "@/config/auto-trader";
import { demoAction, demoBodySettings, demoSetContext, demoStatus, isDemoSession } from "@/lib/auto-trader/demo-sim";

const master = `0x${"ab".repeat(20)}`;
const settings = { ...AUTO_TRADER_DEFAULTS, leverage: 2 };
beforeEach(() => {
	const data = new Map<string, string>();
	vi.stubGlobal("sessionStorage", {
		getItem: (key: string) => data.get(key) ?? null,
		setItem: (key: string, value: string) => void data.set(key, value),
	});
});
afterEach(() => {
	vi.unstubAllGlobals();
	vi.unstubAllEnvs();
});

it("reads settings from registration and settings bodies without invoking a sealing callback", () => {
	const seal = vi.fn(() => ({ settings }));
	expect(demoBodySettings("register", seal)).toBeUndefined();
	expect(seal).not.toHaveBeenCalled();
	expect(demoBodySettings("register", { master, agent: master, sealedKey: {}, settings })).toEqual(settings);
	expect(demoBodySettings("settings", settings)).toEqual(settings);
	expect(demoBodySettings("resume", {})).toBeUndefined();
});
it("registers with usable settings so that resume starts the simulated trader", () => {
	demoSetContext(master, 1000, [{ coin: "BTC", score: 50 }]);
	demoAction(
		master,
		"register",
		demoBodySettings("register", () => ({ settings })),
	);
	expect(demoStatus(master).settings).toEqual(AUTO_TRADER_DEFAULTS);
	demoAction(master, "resume");
	const status = demoStatus(master);
	expect(status.state).toBe("active");
	expect(status.plan?.rows?.map((row) => row.coin)).toContain("BTC");
	demoAction(master, "register", demoBodySettings("register", { settings }));
	expect(demoStatus(master).settings).toEqual(settings);
});
it("simulates a close request: closing first, then flat and paused on the next status read", () => {
	demoSetContext(master, 1000, [{ coin: "BTC", score: 50 }]);
	demoAction(master, "register", settings);
	demoAction(master, "resume");
	demoAction(master, "flatten");
	const closed = demoStatus(master);
	expect(closed.state).toBe("paused");
	expect(closed.plan?.rows?.every((row) => row.curNtl === 0 && row.tgtNtl === 0)).toBe(true);
	demoAction(`0x${"cd".repeat(20)}`, "flatten");
	expect(demoStatus(`0x${"cd".repeat(20)}`).registered).toBe(false);
});
it("stays disabled outside dev builds even when a demo address is stored", () => {
	vi.stubGlobal("window", { location: { search: `?demo=${master}` } });
	vi.stubGlobal("localStorage", { getItem: () => master, setItem: () => {}, removeItem: () => {} });
	vi.stubEnv("DEV", true);
	expect(isDemoSession()).toBe(true);
	vi.stubEnv("DEV", false);
	expect(isDemoSession()).toBe(false);
});
