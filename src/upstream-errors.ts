/*
 * What can go wrong when getting service data, independent of where the data comes from. Details of
 * the upstream failure are in `cause`, for logging.
 */

export class ServiceNotFoundError extends Error {
	override readonly name = "ServiceNotFoundError";
}

/** Upstream responded, but with an error or with unexpected data. */
export class UpstreamError extends Error {
	override readonly name = "UpstreamError";
}

export class UpstreamUnavailableError extends Error {
	override readonly name = "UpstreamUnavailableError";
}

export class UpstreamTimeoutError extends Error {
	override readonly name = "UpstreamTimeoutError";
}
