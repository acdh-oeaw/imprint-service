import type { ValidationTargets } from "hono";
import { validator as honoValidator } from "hono/validator";
import * as v from "valibot";

import { ValidationError } from "./errors";

/** Validates path or query parameters, and throws a `ValidationError` when they are invalid. */
export function validator<
	/** Needed to infer the target-specific type of `c.req.valid()`. */
	TTarget extends keyof ValidationTargets & ("param" | "query"),
	TSchema extends v.GenericSchema,
>(target: TTarget, schema: TSchema) {
	return honoValidator(target, (value) => {
		const result = v.safeParse(schema, value);

		if (!result.success) {
			throw new ValidationError(
				result.issues.map((issue) => {
					return { in: target, name: v.getDotPath(issue) ?? "", message: issue.message };
				}),
			);
		}

		return result.output;
	});
}
