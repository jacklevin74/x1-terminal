// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { clearLegacySession } from "@/lib/storage/clear-legacy-session";

const DERIVED_KEY = "x1-terminal:derived-key:v1";
const SESSION_OWNER = "x1-terminal:session-owner:v1";
const render = vi.hoisted(() => vi.fn());

vi.mock("react-dom/client", () => ({ createRoot: () => ({ render }) }));
vi.mock("@/router", () => ({ getRouter: () => ({}) }));
vi.mock("@/lib/i18n", () => ({ restoreLocale: async () => {} }));

beforeEach(() => {
	vi.resetModules();
	render.mockClear();
	sessionStorage.clear();
	sessionStorage.setItem(DERIVED_KEY, "secret");
	sessionStorage.setItem(SESSION_OWNER, "owner");
	sessionStorage.setItem("x1-terminal:trading-account", "keep");
});
afterEach(() => {
	vi.restoreAllMocks();
	vi.unstubAllGlobals();
});

it("app load clears both keys and nothing else", async () => {
	await import("@/main");
	expect(sessionStorage.getItem(DERIVED_KEY)).toBeNull();
	expect(sessionStorage.getItem(SESSION_OWNER)).toBeNull();
	expect(sessionStorage.getItem("x1-terminal:trading-account")).toBe("keep");
	await vi.waitFor(() => expect(render).toHaveBeenCalledTimes(1));
});

it("the app still boots when session storage is inaccessible", async () => {
	const access = vi.spyOn(window, "sessionStorage", "get").mockImplementation(() => {
		throw new DOMException("denied", "SecurityError");
	});
	await import("@/main");
	expect(access).toHaveBeenCalled();
	await vi.waitFor(() => expect(render).toHaveBeenCalledTimes(1));
});

it("a failure on the first key does not skip the second", () => {
	const remove = vi.spyOn(Storage.prototype, "removeItem").mockImplementationOnce(() => {
		throw new Error("storage error");
	});
	expect(clearLegacySession).not.toThrow();
	expect(remove).toHaveBeenCalledTimes(2);
	expect(sessionStorage.getItem(SESSION_OWNER)).toBeNull();
});

it("does nothing on the server", () => {
	vi.stubGlobal("window", undefined);
	expect(clearLegacySession).not.toThrow();
});
