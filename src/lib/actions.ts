import "server-only";
import { after } from "next/server";
import { unstable_rethrow } from "next/navigation";
import { getLocale } from "next-intl/server";
import { integrations } from "@/config/server-env";
import { createAdminClient } from "@/lib/supabase/admin";
import type { ZodType } from "zod";
import { actionMessage } from "./action-messages";
import { mapDbError, zodFieldErrors, type ActionResult } from "./errors";
import { logger } from "./logger";

export class ActionError extends Error {
  constructor(
    message: string,
    public code = "rule",
    public fieldErrors?: Record<string, string>,
  ) {
    super(message);
  }
}

type DbResult<T> = { data: T; error: { code?: string; message?: string; details?: string | null } | null };

/** Unwraps a Supabase response, converting database errors into safe ActionErrors. */
export function unwrap<T>(result: DbResult<T>, context?: string): NonNullable<T> {
  if (result.error) {
    const mapped = mapDbError(result.error);
    if (mapped.code === "unknown") logger.error("database error", { context, error: result.error });
    throw new ActionError(mapped.message, mapped.code);
  }
  return result.data as NonNullable<T>;
}

export function parseInput<T>(schema: ZodType<T>, input: unknown): T {
  const parsed = schema.safeParse(input);
  if (!parsed.success) {
    throw new ActionError("Please correct the highlighted fields.", "validation", zodFieldErrors(parsed.error));
  }
  return parsed.data;
}

/** The language of the page that called the action; English where there is no request, such as in a job. */
async function readerLocale() {
  try {
    return await getLocale();
  } catch {
    return "en";
  }
}

/** Runs a server action body and returns a serialisable result. Redirects pass through. */
export async function runAction<T>(fn: () => Promise<T>, successMessage?: string): Promise<ActionResult<T>> {
  try {
    const data = await fn();
    drainAutomationQueue();
    return { ok: true, data, message: successMessage && actionMessage(successMessage, await readerLocale()) };
  } catch (error) {
    unstable_rethrow(error);
    if (error instanceof ActionError) {
      const locale = await readerLocale();
      return {
        ok: false,
        error: actionMessage(error.message, locale),
        code: error.code,
        fieldErrors:
          error.fieldErrors &&
          Object.fromEntries(
            Object.entries(error.fieldErrors).map(([field, text]) => [field, actionMessage(text, locale)]),
          ),
      };
    }
    logger.error("action failed", { error: error instanceof Error ? error.message : String(error) });
    const text = actionMessage("Something went wrong. Please try again.", await readerLocale());
    return { ok: false, error: text, code: "unknown" };
  }
}

/** Converts FormData into a plain object (repeated keys become arrays). */
export function formToObject(form: FormData): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, value] of form.entries()) {
    if (typeof value !== "string") continue;
    if (key in out) {
      const existing = out[key];
      out[key] = Array.isArray(existing) ? [...existing, value] : [existing, value];
    } else out[key] = value;
  }
  return out;
}

/**
 * After a successful mutation, process queued automation runs in the
 * background (after the response is sent) so workflows react within seconds.
 * The scheduled cron job remains the safety net. No-op without the service role.
 */
function drainAutomationQueue() {
  if (!integrations.serviceRole) return;
  try {
    after(async () => {
      const { error } = await createAdminClient().rpc("process_automation", { p_limit: 25 });
      if (error) logger.warn("inline automation processing failed", { error: error.message });
    });
  } catch {
    // `after` is unavailable outside a request scope (e.g. unit tests).
  }
}
