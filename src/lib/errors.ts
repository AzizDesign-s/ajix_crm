import type { ZodError } from "zod";

export type ActionResult<T = undefined> =
  | { ok: true; data: T; message?: string }
  | { ok: false; error: string; fieldErrors?: Record<string, string>; code?: string };

type DbError = { code?: string; message?: string; details?: string | null; hint?: string | null };

/**
 * Maps database/PostgREST errors to safe user-facing messages. Business-rule
 * exceptions raised with SQLSTATE P0001/42501 carry curated messages; any
 * other error is replaced by a generic message (details are logged server-side).
 */
export function mapDbError(error: DbError | null | undefined): { message: string; code: string } {
  if (!error) return { message: "Something went wrong.", code: "unknown" };
  switch (error.code) {
    case "P0001":
      return { message: error.message ?? "The request violates a business rule.", code: "rule" };
    case "42501":
      return {
        message: error.message?.includes("row-level security")
          ? "You do not have permission to perform this action."
          : (error.message ?? "You do not have permission to perform this action."),
        code: "forbidden",
      };
    case "23505":
      return { message: "A record with the same unique value already exists.", code: "duplicate" };
    case "23503":
      return { message: "A related record is missing or belongs to another workspace.", code: "reference" };
    case "23514":
      if (error.message === "Enter an expected close date before entering this stage.")
        return { message: error.message, code: "check" };
      return { message: "One of the values is not allowed.", code: "check" };
    case "22P02":
    case "22007":
    case "22008":
      return { message: "One of the values has an invalid format.", code: "format" };
    case "PGRST116":
      return { message: "Record not found.", code: "not_found" };
    default:
      return { message: "Something went wrong. Please try again.", code: "unknown" };
  }
}

export function zodFieldErrors(error: ZodError): Record<string, string> {
  const out: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = issue.path.join(".") || "_form";
    if (!out[key]) out[key] = issue.message;
  }
  return out;
}

export function fail(error: string, extra?: Partial<Extract<ActionResult, { ok: false }>>): ActionResult<never> {
  return { ok: false, error, ...extra };
}
