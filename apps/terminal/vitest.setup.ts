import { beforeEach, vi } from "vitest";
import { useJurisdictionStore } from "./src/stores/use-jurisdiction-store";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

// Vitest does not compile Lingui macros. A test file can still replace these with its own vi.mock.
const macros = vi.hoisted(() => {
	type Input = TemplateStringsArray | string | { message?: string; id?: string };
	function t(input: Input, ...values: unknown[]): string {
		if (typeof input === "string") return input;
		if ("raw" in input) return input.reduce((text, part, i) => text + part + (values[i] ?? ""), "");
		return input.message ?? input.id ?? "";
	}
	function msg(input: Input, ...values: unknown[]) {
		const message = t(input, ...values);
		return { id: message, message };
	}
	return { t, msg };
});
vi.mock("@lingui/core/macro", () => macros);
vi.mock("@lingui/react/macro", () => ({
	useLingui: () => ({ t: macros.t }),
	Trans: ({ children }: { children?: unknown }) => children,
}));

beforeEach(() => {
	useJurisdictionStore.setState({ status: "allowed" });
});
