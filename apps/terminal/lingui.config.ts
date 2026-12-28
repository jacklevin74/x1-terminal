import { defineConfig } from "@lingui/cli"

export default defineConfig({
  catalogs: [
    {
      include: ["src"],
      path: "<rootDir>/src/locales/{locale}/messages",
    },
  ],
	locales: ["en", "zh", "hi", "es", "fr", "ar", "pl", "ru"],
	sourceLocale: "en",
})
