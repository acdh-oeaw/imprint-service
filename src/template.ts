import deCopyrightNotice from "#/content/de/copyright-notice.md" with { type: "text" };
import deMatomoNotice from "#/content/de/matomo-notice.md" with { type: "text" };
import deProjectNature from "#/content/de/project-nature.md" with { type: "text" };
import deResponsiblePersons from "#/content/de/responsible-persons.md" with { type: "text" };
import deTemplate from "#/content/de/template.md" with { type: "text" };
import deWebsiteAim from "#/content/de/website-aim.md" with { type: "text" };
import enCopyrightNotice from "#/content/en/copyright-notice.md" with { type: "text" };
import enMatomoNotice from "#/content/en/matomo-notice.md" with { type: "text" };
import enProjectNature from "#/content/en/project-nature.md" with { type: "text" };
import enResponsiblePersons from "#/content/en/responsible-persons.md" with { type: "text" };
import enTemplate from "#/content/en/template.md" with { type: "text" };
import enWebsiteAim from "#/content/en/website-aim.md" with { type: "text" };

import type { ImprintConfig } from "./imprint-config";
import type { Locale } from "./locales";

type PartialName = Exclude<keyof ImprintConfig, "hasMatomo">;

interface Template {
	template: string;
	partials: Record<PartialName, string>;
}

/** Templates are imported as text, so they are embedded in the compiled executable. */
const templatesByLocale: Record<Locale, Template> = {
	de: {
		template: deTemplate,
		partials: {
			copyrightNotice: deCopyrightNotice,
			matomoNotice: deMatomoNotice,
			projectNature: deProjectNature,
			responsiblePersons: deResponsiblePersons,
			websiteAim: deWebsiteAim,
		},
	},
	en: {
		template: enTemplate,
		partials: {
			copyrightNotice: enCopyrightNotice,
			matomoNotice: enMatomoNotice,
			projectNature: enProjectNature,
			responsiblePersons: enResponsiblePersons,
			websiteAim: enWebsiteAim,
		},
	},
};

const placeholder = /{{\s*(\w+)\s*}}/g;

function isPartialName(name: string, partials: Record<PartialName, string>): name is PartialName {
	return Object.hasOwn(partials, name);
}

/** Fail at startup when a template references an unknown partial. */
for (const [locale, { template, partials }] of Object.entries(templatesByLocale)) {
	for (const [, name] of template.matchAll(placeholder)) {
		if (!isPartialName(name!, partials)) {
			throw new Error(`Unknown placeholder "${name!}" in "${locale}" template`);
		}
	}
}

export function renderTemplate(locale: Locale, { hasMatomo, ...config }: ImprintConfig): string {
	const { template, partials } = templatesByLocale[locale];

	const values: Record<PartialName, string> = {
		copyrightNotice: config.copyrightNotice?.[locale] ?? partials.copyrightNotice,
		matomoNotice: !hasMatomo ? "" : (config.matomoNotice?.[locale] ?? partials.matomoNotice),
		projectNature: config.projectNature?.[locale] ?? partials.projectNature,
		responsiblePersons: config.responsiblePersons?.[locale] ?? partials.responsiblePersons,
		websiteAim: config.websiteAim?.[locale] ?? partials.websiteAim,
	};

	return template.replace(placeholder, (_, name: PartialName) => values[name]);
}
