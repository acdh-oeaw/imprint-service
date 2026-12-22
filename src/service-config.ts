import { type Cache, createCache } from "./cache";
import { type ImprintConfig, ImprintConfigParseError, parseImprintConfig } from "./imprint-config";
import type { Logger } from "./logger";
import { getCustomFieldValue, type RedmineClient } from "./redmine";
import { defaultImprintConfig } from "./render";
import { ServiceNotFoundError } from "./upstream-errors";

/**
 * Imprint configs by service id, from the "ImprintParams" custom field of redmine service issues.
 *
 * Only valid configs are cached, so the size is limited by the number of services. When redmine
 * fails, the last known config is used. A deleted issue or an invalid config is not a redmine
 * failure, and is reported.
 */
export function createServiceImprintConfigs(options: {
	logger: Logger;
	redmine: RedmineClient;
}): Cache<number, ImprintConfig> {
	const { logger, redmine } = options;

	return createCache({
		async load(id) {
			const params = getCustomFieldValue(await redmine.getIssueById(id), "ImprintParams");

			/** The field only exists on service issues. */
			if (params === undefined) {
				throw new ImprintConfigParseError('Missing "ImprintParams" custom field');
			}

			/** Redmine returns an empty string for unset custom fields. */
			if (params === null || (typeof params === "string" && params.trim() === "")) {
				logger.warn({ id }, "Using default imprint config, because ImprintParams is empty");
				return defaultImprintConfig;
			}

			if (typeof params !== "string") {
				throw new ImprintConfigParseError('Expected "ImprintParams" custom field to be text');
			}

			return parseImprintConfig(params);
		},
		ttl: 5 * 60 * 1000,
		retryDelay: 30 * 1000,
		isInvalidating(error) {
			return error instanceof ImprintConfigParseError || error instanceof ServiceNotFoundError;
		},
	});
}
