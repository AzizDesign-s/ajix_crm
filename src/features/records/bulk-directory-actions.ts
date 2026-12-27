"use server";

import { getTranslations } from "next-intl/server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { needsSafeDirectory } from "@/features/crm/workspace-safe-directory-model";
import { ActionError, parseInput, runAction } from "@/lib/actions";
import { getWorkspace } from "@/lib/auth/workspace";
import { can, canWrite } from "@/lib/permissions";
import { rateLimit } from "@/lib/security/rate-limit";
import { createClient } from "@/lib/supabase/server";
import { planWorkspaceExport } from "@/lib/workspace-export";
import { workspaceMatchQuery } from "@/lib/workspace-match-query";
import { archiveRevision } from "@/features/contacts/contact-archive-model";
import { bulkCounts, bulkSelectionLimit } from "./bulk-result";

const entities = {
  leads: "lead",
  contacts: "contact",
  companies: "company",
  deals: "deal",
  products: "product",
} as const;
const table = z.enum(["leads", "contacts", "companies", "deals", "products"]);

/** IDs of every record the current list filters match, up to the bulk limit. */
export async function matchingRecordIds(input: unknown) {
  return runAction(async () => {
    const [ctx, t] = await Promise.all([getWorkspace(), getTranslations("bulkRecords")]);
    const data = parseInput(z.strictObject({ table, filters: z.string().max(4096) }), input);
    if (!can(ctx, `${data.table}.read`) || needsSafeDirectory(ctx))
      throw new ActionError(t("matchFailed"), "forbidden");
    if (!(await rateLimit(`match:${ctx.userId}`, 60, 3600))) throw new ActionError(t("matchFailed"), "rate_limited");
    const hidden = new Set<string>();
    for (const rule of ctx.role.is_superuser ? [] : ctx.fieldPermissions)
      if (rule.entity === entities[data.table] && rule.access === "hidden") hidden.add(rule.field);
    const filterParams = new URLSearchParams(data.filters);
    const plan = planWorkspaceExport(data.table, filterParams, hidden, ctx.userId);
    if (plan.error) throw new ActionError(t("matchFailed"), "validation");
    const match = await workspaceMatchQuery({ ctx, table: data.table, filterParams, plan, hidden, projection: "id" });
    if (!match.ok) throw new ActionError(t("matchFailed"), "validation");
    const { data: rows, error, count } = await match.fetchPage(0, bulkSelectionLimit, true);
    if (error || count === null) throw new ActionError(t("matchFailed"), "unknown");
    if (count > bulkSelectionLimit) throw new ActionError(t("tooMany", { limit: bulkSelectionLimit }), "validation");
    const ids = (rows as unknown as { id: string }[]).map((row) => row.id);
    if (ids.length !== count) throw new ActionError(t("matchFailed"), "conflict");
    return { ids };
  });
}

const tagEntity = z.enum(["leads", "contacts", "companies"]);
export async function bulkTagRecords(entity: string, ids: string[], tag: string | undefined, add: boolean) {
  const t = await getTranslations("bulkRecords");
  return runAction(async () => {
    const ctx = await getWorkspace();
    const data = parseInput(
      z.strictObject({
        entity: tagEntity,
        ids: z.array(z.uuid()).min(1).max(bulkSelectionLimit),
        tag: z.uuid(),
        add: z.boolean(),
      }),
      { entity, ids, tag, add },
    );
    if (!canWrite(ctx, `${data.entity}.update`)) throw new ActionError(t("changeFailed"), "forbidden");
    const result = await (
      await createClient()
    ).rpc("workspace_bulk_tag", {
      p_org: ctx.organization.id,
      p_entity: entities[data.entity],
      p_ids: data.ids,
      p_tag: data.tag,
      p_add: data.add,
    });
    const counts = bulkCounts.safeParse(result.error ? null : result.data);
    if (!counts.success) throw new ActionError(t("changeFailed"), "forbidden");
    revalidatePath(`/[locale]/app/${data.entity}`, "page");
    return counts.data;
  }, t("tagsUpdated"));
}

export async function bulkArchiveDirectory(entity: string, items: unknown) {
  const t = await getTranslations("bulkRecords");
  return runAction(async () => {
    const ctx = await getWorkspace();
    const data = parseInput(
      z.strictObject({
        entity: z.enum(["contacts", "companies"]),
        items: z
          .array(z.strictObject({ id: z.uuid(), revision: archiveRevision }))
          .min(1)
          .max(100),
      }),
      { entity, items },
    );
    if (!canWrite(ctx, `${data.entity}.update`)) throw new ActionError(t("changeFailed"), "forbidden");
    const result = await (
      await createClient()
    ).rpc("workspace_bulk_directory_archive", {
      p_org: ctx.organization.id,
      p_entity: entities[data.entity],
      p_items: data.items,
    });
    const counts = bulkCounts.safeParse(result.error ? null : result.data);
    if (!counts.success) throw new ActionError(t("changeFailed"), "forbidden");
    revalidatePath(`/[locale]/app/${data.entity}`, "page");
    return counts.data;
  }, t("archived"));
}
