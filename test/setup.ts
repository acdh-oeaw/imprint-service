/** Preloaded by `bun test`, because `src/env.ts` reads the environment when it is first imported. */

import { credentials, redmineStub } from "./redmine-stub";

if (process.env.REDMINE_LIVE !== "1") {
	process.env.REDMINE_API_BASE_URL = redmineStub.start();
	process.env.REDMINE_USER = credentials.user;
	process.env.REDMINE_PASSWORD = credentials.password;
	process.env.LOG_LEVEL = "silent";
}
