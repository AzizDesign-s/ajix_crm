"use server";

import { z } from "zod";
import { getTranslations } from "next-intl/server";
import { getWorkspace } from "@/lib/auth/workspace";
import type { ActionResult } from "@/lib/errors";
import { createClient } from "@/lib/supabase/server";
import {
  collaborationEntity,
  mentionPeople,
  textVersions,
  type MentionPerson,
  type TextVersion,
} from "./collaboration-model";

const target = z.strictObject({ workspaceId: z.uuid(), entity: collaborationEntity, entityId: z.uuid() });

async function call<T>(
  input: unknown,
  schema: z.ZodType<z.infer<typeof target>>,
  name: string,
  extra: (data: Record<string, unknown>) => Record<string, unknown>,
  output: z.ZodType<T>,
): Promise<ActionResult<T>> {
  const t = await getTranslations("collaboration");
  const parsed = schema.safeParse(input);
  if (!parsed.success) return { ok: false, error: t("failed"), code: "validation" };
  const d = parsed.data;
  try {
    const ctx = await getWorkspace();
    if (ctx.organization.id !== d.workspaceId) return { ok: false, error: t("failed"), code: "forbidden" };
    // The database repeats the record's own access rules for the caller and for each person named.
    const result = await (
      await createClient()
    ).rpc(name, { p_org: d.workspaceId, p_entity: d.entity, p_record: d.entityId, ...extra(d) });
    const data = output.safeParse(result.data);
    if (result.error || !data.success) return { ok: false, error: t("failed"), code: "forbidden" };
    return { ok: true, data: data.data };
  } catch {
    return { ok: false, error: t("failed"), code: "unknown" };
  }
}

export async function loadMentionPeople(input: unknown): Promise<ActionResult<MentionPerson[]>> {
  return call(input, target, "workspace_mention_candidates", () => ({}), mentionPeople);
}

export async function addMentions(input: unknown): Promise<ActionResult<number>> {
  const schema = target.extend({ source: z.uuid(), users: z.array(z.uuid()).min(1).max(10) });
  return call(
    input,
    schema,
    "workspace_add_mentions",
    (d) => ({ p_source: d.source, p_users: d.users }),
    z.number().int(),
  );
}

export async function loadTextVersions(input: unknown): Promise<ActionResult<TextVersion[]>> {
  const schema = target.extend({ source: z.uuid() });
  return call(input, schema, "workspace_text_versions", (d) => ({ p_source: d.source }), textVersions);
}
