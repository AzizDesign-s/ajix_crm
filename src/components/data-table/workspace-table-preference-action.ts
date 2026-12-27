"use server";

import { z } from "zod";
import { resolveWorkspace } from "@/lib/auth/workspace";
import { can } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { recordColumnScope, recordDensities } from "./record-column-visibility-model";

const entities = ["leads", "contacts", "companies", "products", "deals"] as const;
const operation = z.enum(["read", "save", "clear"]);
const id = z.string().regex(/^[a-z_]{1,32}$/);
const layout = z.strictObject({
  order: z.array(id).max(16),
  hidden: z.array(id).max(16),
  density: z.enum(recordDensities),
});

export async function syncWorkspaceTable(scope: string, op: unknown, input?: unknown) {
  const fail = { ok: false } as const;
  const work = await resolveWorkspace();
  const requested = operation.safeParse(op);
  if (!work.ok || !requested.success) return fail;
  const { ctx } = work;
  const entity = entities.find((name) => recordColumnScope(name, ctx.organization.id, ctx.userId) === scope);
  if (!entity || !can(ctx, entity + ".read")) return fail;
  const patch = requested.data === "save" ? layout.safeParse(input) : null;
  if (patch && !patch.success) return fail;
  const db = await createClient();
  const { data, error } = await db.rpc("workspace_table_preference", {
    p_org: ctx.organization.id,
    p_entity: entity,
    p_operation: requested.data,
    p_layout: patch?.data ?? null,
  });
  if (error) return fail;
  if (data === null) return { ok: true, layout: null } as const;
  const parsed = layout.safeParse(data);
  return parsed.success ? ({ ok: true, layout: parsed.data } as const) : fail;
}
