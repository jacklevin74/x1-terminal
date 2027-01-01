import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { contentSecurityPolicy, cspDirectives, securityHeaders } from "@/config/security-headers";

interface VercelHeaderRule {
	source: string;
	headers: { key: string; value: string }[];
}

const vercelConfig = JSON.parse(readFileSync(resolve(import.meta.dirname, "../../../../../vercel.json"), "utf8")) as {
	headers: VercelHeaderRule[];
};

describe("security-headers CSP", () => {
	it("allows only the SSR bootstrap-compatible script sources", () => {
		expect(cspDirectives["script-src"]).toBe("'self' blob: 'unsafe-inline'");
	});

	it("does not allow bare https: in connect-src", () => {
		const connectSrc = cspDirectives["connect-src"] ?? "";
		expect(connectSrc.split(" ")).not.toContain("https:");
	});

	it("does not allow bare wss: in connect-src", () => {
		const connectSrc = cspDirectives["connect-src"] ?? "";
		expect(connectSrc.split(" ")).not.toContain("wss:");
	});

	it("does not allow bare https: in frame-src", () => {
		const frameSrc = cspDirectives["frame-src"] ?? "";
		expect(frameSrc.split(" ")).not.toContain("https:");
	});

	it("allows blob: iframes for the TradingView charting library", () => {
		const frameSrc = cspDirectives["frame-src"] ?? "";
		expect(frameSrc.split(" ")).toContain("blob:");
	});

	it("allows blob: stylesheets for the chart custom_css_url", () => {
		const styleSrc = cspDirectives["style-src"] ?? "";
		expect(styleSrc.split(" ")).toContain("blob:");
	});

	it("keeps object-src as 'none'", () => {
		expect(cspDirectives["object-src"]).toBe("'none'");
	});

	it("keeps frame-ancestors as 'none'", () => {
		expect(cspDirectives["frame-ancestors"]).toBe("'none'");
	});

	it("keeps base-uri as 'self'", () => {
		expect(cspDirectives["base-uri"]).toBe("'self'");
	});

	it("serializes all directives into the policy string", () => {
		for (const directive of Object.keys(cspDirectives)) {
			expect(contentSecurityPolicy).toContain(directive);
		}
	});

	it("does not repeat sources within a directive", () => {
		for (const value of Object.values(cspDirectives)) {
			const sources = value.split(" ");
			expect(new Set(sources).size).toBe(sources.length);
		}
	});
});

describe("vercel.json security headers", () => {
	it("serves exactly the headers defined in security-headers.ts on every path", () => {
		const rules = vercelConfig.headers.filter((rule) => rule.source === "/(.*)");
		expect(rules).toHaveLength(1);
		const served = Object.fromEntries(rules[0].headers.map(({ key, value }) => [key.toLowerCase(), value]));
		expect(served).toEqual(securityHeaders);
	});

	it("does not override the security headers on narrower paths", () => {
		const overridden = vercelConfig.headers
			.filter((rule) => rule.source !== "/(.*)")
			.flatMap((rule) => rule.headers.map(({ key }) => key.toLowerCase()))
			.filter((key) => key in securityHeaders);
		expect(overridden).toEqual([]);
	});
});
