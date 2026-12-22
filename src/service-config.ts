import { createCache } from "./cache";
import { type ImprintConfig, ImprintConfigParseError, parseImprintConfig } from "./imprint-config";
import { getCustomFieldValue, getRedmineIssueById, RedmineHttpError } from "./redmine";

/** Imprint config from the "ImprintParams" custom field of a redmine service issue. */
async function loadServiceImprintConfig(id: number): Promise<ImprintConfig> {
	const params = getCustomFieldValue(await getRedmineIssueById(id), "ImprintParams");

	/** Redmine returns an empty string for unset custom fields. */
	if (typeof params !== "string" || params.trim() === "") {
		throw new ImprintConfigParseError('Missing "ImprintParams" custom field');
	}

	return parseImprintConfig(params);
}

/**
 * Only valid configs are cached, so the size is limited by the number of services. When redmine
 * fails, the last known config is used. A deleted issue or an invalid config is not a redmine
 * failure, and is reported.
 */
export const serviceImprintConfigs = createCache({
	load: loadServiceImprintConfig,
	ttl: 5 * 60 * 1000,
	retryDelay: 30 * 1000,
	isInvalidating(error) {
		return (
			error instanceof ImprintConfigParseError ||
			(error instanceof RedmineHttpError && error.response.status === 404)
		);
	},
});
