import { type Cache, createCache } from "./cache";
import { type ImprintConfig, ImprintConfigParseError, parseImprintConfig } from "./imprint-config";
import { getCustomFieldValue, type RedmineClient } from "./redmine";
import { ServiceNotFoundError } from "./upstream-errors";

/**
 * Imprint configs by service id, from the "ImprintParams" custom field of redmine service issues.
 *
 * Only valid configs are cached, so the size is limited by the number of services. When redmine
 * fails, the last known config is used. A deleted issue or an invalid config is not a redmine
 * failure, and is reported.
 */
export function createServiceImprintConfigs(redmine: RedmineClient): Cache<number, ImprintConfig> {
	return createCache({
		async load(id) {
			const params = getCustomFieldValue(await redmine.getIssueById(id), "ImprintParams");

			/** Redmine returns an empty string for unset custom fields. */
			if (typeof params !== "string" || params.trim() === "") {
				throw new ImprintConfigParseError('Missing "ImprintParams" custom field');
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
