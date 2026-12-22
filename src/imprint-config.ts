import * as v from "valibot";

/**
 * Treats blank text as unset, like a key without value (which is parsed as `null`), because authors
 * use `""` to mean that there is no custom text.
 */
function unsetWhenBlank<TSchema extends v.GenericSchema>(schema: TSchema) {
	return v.nullish(
		v.pipe(
			v.unknown(),
			v.transform((input) => (typeof input === "string" && input.trim() === "" ? null : input)),
			v.nullable(schema),
		),
	);
}

const localizedTextSchema = unsetWhenBlank(
	v.object({
		de: unsetWhenBlank(v.string()),
		en: unsetWhenBlank(v.string()),
	}),
);

const imprintConfigSchema = v.object({
	/** We ignore `language` setting from redmine. */
	copyrightNotice: localizedTextSchema,
	/**
	 * `Bun.YAML` implements YAML 1.2, which parses 'yes'/'no'/'on'/'off' as strings, so we accept
	 * those as booleans ourselves for backwards compatibility with YAML 1.1.
	 */
	hasMatomo: v.optional(
		v.union([
			v.boolean(),
			v.pipe(
				v.string(),
				v.toLowerCase(),
				v.picklist(["yes", "no", "on", "off"]),
				v.transform((input) => input === "yes" || input === "on"),
			),
		]),
		true,
	),
	matomoNotice: localizedTextSchema,
	projectNature: localizedTextSchema,
	responsiblePersons: localizedTextSchema,
	websiteAim: localizedTextSchema,
});

export type ImprintConfig = v.InferOutput<typeof imprintConfigSchema>;

export class ImprintConfigParseError extends Error {
	constructor(message: string, options?: ErrorOptions) {
		super(message, options);
		this.name = "ImprintConfigParseError";
	}
}

function parseYaml(input: string): unknown {
	try {
		return Bun.YAML.parse(input);
	} catch (error) {
		throw new ImprintConfigParseError(error instanceof Error ? error.message : "Invalid yaml", {
			cause: error,
		});
	}
}

/** Parses and validates a yaml imprint config, as authored in a redmine service issue. */
export function parseImprintConfig(input: string): ImprintConfig {
	if (input.trim() === "") {
		throw new ImprintConfigParseError("Empty imprint config");
	}

	const result = v.safeParse(imprintConfigSchema, parseYaml(input));

	if (!result.success) {
		throw new ImprintConfigParseError(v.summarize(result.issues), { cause: result.issues });
	}

	return result.output;
}
