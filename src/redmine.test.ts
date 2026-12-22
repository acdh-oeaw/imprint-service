import { afterEach, describe, expect, it } from "bun:test";

import { createRedmineClient, type RedmineClient } from "./redmine";
import {
	ServiceNotFoundError,
	UpstreamError,
	UpstreamTimeoutError,
	UpstreamUnavailableError,
} from "./upstream-errors";

const servers: Array<Bun.Server<undefined>> = [];

afterEach(async () => {
	await Promise.all(servers.splice(0).map(async (server) => server.stop(true)));
});

/** Client for a local server, which responds with the given handler. */
function setup(handler: (request: Request, count: number) => Response | Promise<Response>): {
	client: RedmineClient;
	getRequestCount: () => number;
} {
	let count = 0;
	const server = Bun.serve({
		hostname: "127.0.0.1",
		port: 0,
		fetch(request) {
			return handler(request, ++count);
		},
	});
	servers.push(server);
	const client = createRedmineClient({
		baseUrl: String(server.url),
		user: "user",
		password: "password",
		timeout: 100,
	});
	return { client, getRequestCount: () => count };
}

async function getError(promise: Promise<unknown>): Promise<unknown> {
	return promise.then(
		() => null,
		(error: unknown) => error,
	);
}

const issue = { custom_fields: [{ name: "ImprintParams", value: "hasMatomo: true" }] };

describe("createRedmineClient", () => {
	it("should request an issue with credentials", async () => {
		const { client } = setup((request) => {
			expect(new URL(request.url).pathname).toBe("/issues/1.json");
			expect(request.headers.get("Authorization")).toBe(`Basic ${btoa("user:password")}`);
			return Response.json({ issue });
		});
		expect(await client.getIssueById(1)).toEqual(issue);
	});

	it("should ping redmine", async () => {
		const { client } = setup(() => new Response("Redmine"));
		expect(await client.ping()).toBeUndefined();
	});

	it("should throw when the issue does not exist", async () => {
		const { client } = setup(() => new Response(null, { status: 404 }));
		expect(await getError(client.getIssueById(1))).toBeInstanceOf(ServiceNotFoundError);
		/** Not a missing service, when it is not about an issue. */
		expect(await getError(client.ping())).toBeInstanceOf(UpstreamError);
	});

	it("should not retry rejected credentials", async () => {
		const { client, getRequestCount } = setup(() => new Response(null, { status: 401 }));
		expect(await getError(client.getIssueById(1))).toBeInstanceOf(UpstreamError);
		expect(getRequestCount()).toBe(1);
	});

	it("should retry transient errors", async () => {
		const { client, getRequestCount } = setup((_request, count) => {
			return count < 3 ? new Response(null, { status: 503 }) : Response.json({ issue });
		});
		expect(await client.getIssueById(1)).toEqual(issue);
		expect(getRequestCount()).toBe(3);
	});

	it("should give up after three attempts", async () => {
		const { client, getRequestCount } = setup(() => new Response(null, { status: 503 }));
		expect(await getError(client.getIssueById(1))).toBeInstanceOf(UpstreamError);
		expect(getRequestCount()).toBe(3);
	});

	it("should throw on unexpected response bodies", async () => {
		for (const body of ["<html>", "{}"]) {
			const { client } = setup(() => new Response(body));
			expect(await getError(client.getIssueById(1))).toBeInstanceOf(UpstreamError);
		}
	});

	it("should throw when redmine does not respond in time", async () => {
		const { client } = setup(async () => {
			await Bun.sleep(300);
			return new Response(null);
		});
		expect(await getError(client.getIssueById(1))).toBeInstanceOf(UpstreamTimeoutError);
	});

	it("should throw when redmine is unreachable", async () => {
		const client = createRedmineClient({
			baseUrl: "http://127.0.0.1:9",
			user: "user",
			password: "password",
		});
		expect(await getError(client.ping())).toBeInstanceOf(UpstreamUnavailableError);
	});
});
