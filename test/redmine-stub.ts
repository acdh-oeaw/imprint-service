/** Local stand-in for the redmine api, so tests do not need network access or credentials. */

type StubHandler = (request: Request) => Response | Promise<Response>;

export const credentials = { user: "stub-user", password: "stub-password" };

const authorization = `Basic ${btoa(`${credentials.user}:${credentials.password}`)}`;

let handler: StubHandler | null = null;
let requests: Array<string> = [];

function handleRequest(request: Request): Response {
	const { pathname } = new URL(request.url);

	if (pathname === "/") {
		return new Response("Redmine");
	}

	if (request.headers.get("Authorization") !== authorization) {
		return new Response(null, { status: 401 });
	}

	const id = /^\/issues\/(\d+)\.json$/.exec(pathname)?.[1];
	if (id == null || id === "999999999") {
		return new Response(null, { status: 404 });
	}

	return createIssueResponse("hasMatomo: true");
}

export function createIssueResponse(imprintParams: string): Response {
	return Response.json({
		issue: { custom_fields: [{ name: "ImprintParams", value: imprintParams }] },
	});
}

export const redmineStub = {
	start(): string {
		const server = Bun.serve({
			hostname: "127.0.0.1",
			port: 0,
			fetch(request) {
				requests.push(new URL(request.url).pathname);
				return (handler ?? handleRequest)(request);
			},
		});
		server.unref();
		return String(server.url);
	},
	/** Overrides all responses until `reset()`. */
	use(override: StubHandler): void {
		handler = override;
	},
	reset(): void {
		handler = null;
		requests = [];
	},
	/** Pathnames requested since the last `reset()`. */
	getRequests(): ReadonlyArray<string> {
		return requests;
	},
};
