import "server-only";
import { getTranslations } from "next-intl/server";
import type { BulkAction } from "@/components/data-table/record-table";
import { getTags } from "@/features/crm/lookups";
import { visibleWorkspaceFields } from "@/lib/workspace-list-visibility";
import { canWrite, fieldAccess, type WorkspaceContext } from "@/lib/permissions";

/** Tag and archive choices this role may use on a list. The database checks every record again. */
export async function directoryBulkActions(
  ctx: WorkspaceContext,
  table: "leads" | "contacts" | "companies",
): Promise<BulkAction[]> {
  if (!canWrite(ctx, `${table}.update`)) return [];
  const entity = { leads: "lead", contacts: "contact", companies: "company" }[table];
  const t = await getTranslations("bulkRecords");
  const actions: BulkAction[] = [];
  if (fieldAccess(ctx, entity, "tags") === "edit" && fieldAccess(ctx, entity, "id") !== "hidden") {
    const options = (await getTags(ctx.organization.id)).map((tag) => ({ value: tag.id, label: tag.name }));
    if (options.length)
      actions.push(
        { key: "tag_add", label: t("addTag"), options, optionLabel: t("chooseTag") },
        { key: "tag_remove", label: t("removeTag"), options, optionLabel: t("chooseTag") },
      );
  }
  if (
    table !== "leads" &&
    visibleWorkspaceFields(ctx, entity, ["archive", "archived_at", "id", "updated_at"]).length === 4 &&
    ["archive", "archived_at"].every((field) => fieldAccess(ctx, entity, field) === "edit")
  )
    actions.push({ key: "archive", label: t("archive"), confirm: t("archiveConfirm"), pageOnly: true });
  return actions;
}
