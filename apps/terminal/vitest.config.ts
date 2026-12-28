import { lingui } from "@lingui/vite-plugin";
import { defineConfig } from "vitest/config";
import viteTsConfigPaths from "vite-tsconfig-paths";

export default defineConfig({
	plugins: [lingui(), viteTsConfigPaths({ projects: ["./tsconfig.json"] })],
	test: {
		environment: "node",
		setupFiles: ["./vitest.setup.ts"],
	},
});
