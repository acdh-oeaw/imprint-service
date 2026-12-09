import { convertMarkdownToHtml } from "./conversion";
import type { ImprintConfig } from "./imprint-config";
import type { Locale } from "./locales";
import { renderTemplate } from "./template";

export const formats = ["html", "markdown", "xhtml"] as const;

export type Format = (typeof formats)[number];

const contentTypes = {
	html: "text/html",
	markdown: "text/markdown",
	xhtml: "application/xhtml+xml",
} satisfies Record<Format, string>;

/** Used when no redmine service is given. */
export const defaultImprintConfig: ImprintConfig = { hasMatomo: true };

export interface RenderedImprint {
	body: string;
	contentType: string;
}

export function renderImprint(
	config: ImprintConfig,
	params: { format: Format; locale: Locale },
): RenderedImprint {
	const { format, locale } = params;
	const markdown = renderTemplate(locale, config);
	const body = format === "markdown" ? markdown : convertMarkdownToHtml(markdown);

	return { body, contentType: `${contentTypes[format]}; charset=UTF-8` };
}
