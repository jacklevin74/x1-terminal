import { i18n, type Messages } from "@lingui/core";
import { STORAGE_KEYS } from "@/config/app";
import { defaultLocale, type LocaleCode, locales } from "@/config/i18n";
import { messages as enMessages } from "@/locales/en/messages.po";

export { resolveNumberFormatLocale } from "@/config/i18n";

i18n.loadAndActivate({ locale: defaultLocale, messages: enMessages });

const catalogImports = import.meta.glob<{ messages: Messages }>([
	"../locales/*/messages.po",
	"!../locales/en/messages.po",
]);

let latestRequest = 0;

async function activate(locale: LocaleCode, save: boolean) {
	const request = ++latestRequest;
	if (locale !== i18n.locale) {
		const messages =
			locale === defaultLocale ? enMessages : (await catalogImports[`../locales/${locale}/messages.po`]()).messages;
		// A slower import must not undo a more recent choice.
		if (request !== latestRequest) return;
		i18n.loadAndActivate({ locale, messages });
	}
	document.documentElement.lang = locale;
	if (save) {
		try {
			localStorage.setItem(STORAGE_KEYS.LOCALE, locale);
		} catch {
			// Private browsing may allow language changes only for this tab.
		}
	}
}

export function dynamicActivate(locale: LocaleCode) {
	return activate(locale, true);
}

export async function restoreLocale() {
	try {
		const saved = localStorage.getItem(STORAGE_KEYS.LOCALE);
		if (saved && Object.hasOwn(locales, saved)) await activate(saved as LocaleCode, false);
	} catch {
		// Keep English available if storage or the saved catalog is unavailable.
	}
}
