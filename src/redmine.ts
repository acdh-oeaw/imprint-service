import * as v from "valibot";

import {
	ServiceNotFoundError,
	UpstreamError,
	UpstreamTimeoutError,
	UpstreamUnavailableError,
} from "./upstream-errors";

const maxAttempts = 3;
const retryStatusCodes = new Set([408, 425, 429, 500, 502, 503, 504]);

const redmineIssueSchema = v.object({
	issue: v.object({
		/** Only present when the issue's tracker has custom fields. */
		custom_fields: v.optional(
			v.array(
				v.object({
					name: v.string(),
					value: v.unknown(),
				}),
			),
			[],
		),
	}),
});

export type RedmineIssue = v.InferOutput<typeof redmineIssueSchema>["issue"];

export interface RedmineClient {
	/** Ensure redmine api is available. */
	ping: () => Promise<void>;
	getIssueById: (id: number) => Promise<RedmineIssue>;
}

export interface RedmineClientOptions {
	baseUrl: string;
	user: string;
	password: string;
	/** Timeout per attempt, in milliseconds. */
	timeout?: number;
}

function getRetryDelay(response: Response): number {
	const seconds = Number(response.headers.get("retry-after"));
	/** Fall back to a short delay when the header is missing, invalid or unreasonably long. */
	return seconds >= 1 && seconds <= 10 ? seconds * 1000 : 250;
}

/** Redmine could not be reached, or did not respond in time. */
function createConnectionError(cause: unknown): Error {
	return cause instanceof DOMException && cause.name === "TimeoutError"
		? new UpstreamTimeoutError("Redmine request timed out", { cause })
		: new UpstreamUnavailableError("Unable to connect to redmine", { cause });
}

function createStatusError(response: Response): UpstreamError {
	return new UpstreamError(
		`Redmine responded with ${String(response.status)} ${response.statusText}`,
	);
}

export function createRedmineClient(options: RedmineClientOptions): RedmineClient {
	const { baseUrl, user, password, timeout = 10_000 } = options;

	const credentials = Buffer.from(`${user}:${password}`, "utf-8").toString("base64");

	/** Retries transient upstream errors. Returns the last response, also when it is not ok. */
	async function request(pathname: string, headers?: Record<string, string>): Promise<Response> {
		const url = new URL(pathname, baseUrl);

		for (let attempt = 1; ; attempt++) {
			let response: Response;

			try {
				response = await fetch(url, { headers, signal: AbortSignal.timeout(timeout) });
			} catch (error) {
				throw createConnectionError(error);
			}

			if (response.ok) {
				return response;
			}

			await response.body?.cancel();

			if (attempt >= maxAttempts || !retryStatusCodes.has(response.status)) {
				return response;
			}

			await Bun.sleep(getRetryDelay(response));
		}
	}

	return {
		async ping() {
			const response = await request("/");

			if (!response.ok) {
				throw createStatusError(response);
			}

			await response.body?.cancel();
		},
		async getIssueById(id) {
			const response = await request(`/issues/${String(id)}.json`, {
				Accept: "application/json",
				Authorization: `Basic ${credentials}`,
			});

			if (response.status === 404) {
				throw new ServiceNotFoundError(`Redmine issue ${String(id)} does not exist`);
			}

			if (!response.ok) {
				throw createStatusError(response);
			}

			let text: string;

			try {
				text = await response.text();
			} catch (error) {
				throw createConnectionError(error);
			}

			try {
				return v.parse(redmineIssueSchema, JSON.parse(text)).issue;
			} catch (error) {
				throw new UpstreamError("Unexpected response from redmine", { cause: error });
			}
		},
	};
}

export function getCustomFieldValue(issue: RedmineIssue, name: string): unknown {
	return issue.custom_fields.find((field) => field.name === name)?.value;
}
