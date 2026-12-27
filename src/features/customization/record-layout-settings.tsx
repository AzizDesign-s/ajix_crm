import "server-only";
import { getTranslations } from "next-intl/server";
import { z } from "zod";
import { buttonClass } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Alert, ErrorState } from "@/components/ui/feedback";
import { needsSafeDirectory } from "@/features/crm/workspace-safe-directory-model";
import { Link } from "@/i18n/navigation";
import { canWrite, type WorkspaceContext } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { RecordLayoutEditor } from "./record-layout-editor";
import { standardLayoutFields } from "./record-layout-fields";
import { layoutEntities, layoutTables, recordLayoutSchema } from "./record-layout-model";

const listed = z.object({
  layouts: z.array(z.object({ role: z.string().nullable(), layout: recordLayoutSchema })),
  roles: z.array(z.object({ id: z.string(), name: z.string() })),
});

export async function RecordLayoutSettings({
  ctx,
  locale,
  entity: wanted,
  role: wantedRole,
}: {
  ctx: WorkspaceContext;
  locale: string;
  entity: unknown;
  role: unknown;
}) {
  const [t, nav, db] = await Promise.all([getTranslations("recordLayouts"), getTranslations("nav"), createClient()]);
  const entity = layoutEntities.find((item) => item === wanted) ?? "lead";
  if (!canWrite(ctx, "customization.manage") || needsSafeDirectory(ctx)) return <Alert>{t("refused")}</Alert>;
  const { data, error } = await db.rpc("workspace_record_layout", {
    p_org: ctx.organization.id,
    p_entity: entity,
    p_operation: "list",
  });
  const parsed = listed.safeParse(error ? null : data);
  if (!parsed.success) return <ErrorState title={t("unavailable")} />;
  const { layouts, roles } = parsed.data;
  const role = roles.find((item) => item.id === wantedRole) ?? null;
  const find = (id: string | null) => layouts.find((item) => item.role === id)?.layout ?? null;
  const saved = find(role?.id ?? null);
  const inherited = role ? find(null) : null;
  const href = (nextEntity: string, nextRole: string | null) =>
    `/app/settings/record-layouts?entity=${nextEntity}${nextRole ? `&role=${nextRole}` : ""}`;
  const choice = (key: string, label: string, target: string, selected: boolean, mark = false) => (
    <Link
      key={key}
      href={target}
      aria-current={selected ? "page" : undefined}
      className={buttonClass(selected ? "primary" : "outline", "sm")}
    >
      {label}
      {mark ? <span className="ms-1 text-xs">({t("hasOwn")})</span> : null}
    </Link>
  );
  return (
    <div className="space-y-4">
      <Card>
        <CardHeader title={t("title")} description={t("description")} />
        <CardBody className="space-y-4">
          <nav aria-label={t("recordType")} className="flex flex-wrap gap-2">
            {layoutEntities.map((item) =>
              choice(item, nav(layoutTables[item]), href(item, role?.id ?? null), item === entity),
            )}
          </nav>
          <nav aria-label={t("appliesTo")} className="flex flex-wrap gap-2">
            {choice("workspace", t("everyone"), href(entity, null), !role, Boolean(find(null)))}
            {roles.map((item) =>
              choice(item.id, item.name, href(entity, item.id), item.id === role?.id, Boolean(find(item.id))),
            )}
          </nav>
          <Alert>{t("notAccess")}</Alert>
        </CardBody>
      </Card>
      <RecordLayoutEditor
        // A new choice or a saved change starts from the stored layout again.
        key={[entity, role?.id ?? "", JSON.stringify(saved)].join("|")}
        entity={entity}
        role={role?.id ?? null}
        fields={await standardLayoutFields(ctx, entity, locale)}
        saved={saved}
        inherited={inherited}
      />
    </div>
  );
}
