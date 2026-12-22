import { describe, expect, it } from "bun:test";

import { defaultImprintConfig, renderImprint } from "./render";

describe("renderImprint", () => {
	it("should render markdown", () => {
		const { body, contentType } = renderImprint(defaultImprintConfig, {
			format: "markdown",
			locale: "en",
		});
		expect(contentType).toBe("text/markdown; charset=UTF-8");
		expect(body).toMatch(/## Legal disclosure/i);
	});

	it("should render html and xhtml", () => {
		for (const [format, contentType] of [
			["html", "text/html; charset=UTF-8"],
			["xhtml", "application/xhtml+xml; charset=UTF-8"],
		] as const) {
			const result = renderImprint(defaultImprintConfig, { format, locale: "de" });
			expect(result.contentType).toBe(contentType);
			expect(result.body).toMatch(/<h2>Offenlegung/i);
		}
	});

	it("should use custom text from the config", () => {
		const { body } = renderImprint(
			{ hasMatomo: true, websiteAim: { en: "Custom website aim" } },
			{ format: "markdown", locale: "en" },
		);
		expect(body).toContain("Custom website aim");
	});

	it("should omit the matomo notice when hasMatomo is false", () => {
		const params = { format: "markdown", locale: "en" } as const;
		const withMatomo = renderImprint({ hasMatomo: true, matomoNotice: { en: "MATOMO" } }, params);
		const withoutMatomo = renderImprint(
			{ hasMatomo: false, matomoNotice: { en: "MATOMO" } },
			params,
		);
		expect(withMatomo.body).toContain("MATOMO");
		expect(withoutMatomo.body).not.toContain("MATOMO");
	});
});
