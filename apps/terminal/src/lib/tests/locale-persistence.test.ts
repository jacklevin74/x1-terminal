// @vitest-environment jsdom
import { beforeEach, expect, it, vi } from "vitest";
import { STORAGE_KEYS } from "@/config/app";
import { resolveNumberFormatLocale } from "@/config/i18n";

beforeEach(() => {
	localStorage.clear();
	document.documentElement.lang = "en";
	vi.resetModules();
});

it.each([
	["pl", "Ustawienia", "pl-PL"],
	["ru", "Настройки", "ru-RU"],
] as const)("restores %s on a new page and remembers switching back to English", async (locale, settings, format) => {
	const first = await import("@/lib/i18n");
	await first.dynamicActivate(locale);
	expect(localStorage.getItem(STORAGE_KEYS.LOCALE)).toBe(locale);
	vi.resetModules();
	const next = await import("@/lib/i18n");
	const { i18n } = await import("@lingui/core");
	expect(i18n.locale).toBe("en");
	await next.restoreLocale();
	expect(i18n.locale).toBe(locale);
	expect(Object.values(i18n.messages)).toContainEqual([settings]);
	expect(document.documentElement.lang).toBe(locale);
	expect(resolveNumberFormatLocale("auto", locale)).toBe(format);
	await next.dynamicActivate("en");
	expect(localStorage.getItem(STORAGE_KEYS.LOCALE)).toBe("en");
	expect(i18n.locale).toBe("en");
});

it("keeps the latest selection when a previous catalog is still loading", async () => {
	const { dynamicActivate } = await import("@/lib/i18n");
	await Promise.all([dynamicActivate("pl"), dynamicActivate("en")]);
	expect(document.documentElement.lang).toBe("en");
	expect(localStorage.getItem(STORAGE_KEYS.LOCALE)).toBe("en");
});

it("ignores unknown saved languages", async () => {
	localStorage.setItem(STORAGE_KEYS.LOCALE, "unknown");
	const { restoreLocale } = await import("@/lib/i18n");
	await restoreLocale();
	expect(document.documentElement.lang).toBe("en");
});
