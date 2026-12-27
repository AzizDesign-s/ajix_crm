import "server-only";
import { getTranslations } from "next-intl/server";
import { z } from "zod";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { DescriptionList } from "@/components/ui/page-header";
import type { WorkspaceContext } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { formatCurrency } from "@/lib/utils";
import { profileCustomRevision, profileCustomScalarKind } from "./profile-custom-scalar";
import { ProfileCustomTextForm } from "./profile-custom-text-form";

const field = z.object({
  key: z.string().regex(/^[a-z][a-z0-9_]{0,40}$/),
  label: z.string().min(1).max(200),
  labelAr: z.string().max(200).nullable(),
  kind: z.enum([
    "text",
    "textarea",
    "number",
    "currency",
    "date",
    "boolean",
    "select",
    "multiselect",
    "email",
    "phone",
    "url",
  ]),
  value: z.union([
    z.string().min(1).max(2000),
    z.number().finite(),
    z.boolean(),
    z.array(z.string().min(1).max(500)).min(1).max(30),
  ]),
});
const projected = z.array(z.unknown()).max(41);
const editorSchema = z
  .array(
    z.object({
      key: z.string().regex(/^[a-z][a-z0-9_]{0,40}$/),
      label: z.string().max(200),
      labelAr: z.string().max(200).nullable(),
      required: z.boolean(),
      kind: profileCustomScalarKind,
      options: z.array(z.string().min(1).max(500)).max(100),
      revision: profileCustomRevision,
      value: z.string().max(2000).nullable(),
    }),
  )
  .max(40);

export async function ProfileCustomFields({
  ctx,
  id,
  entity,
  locale,
}: {
  ctx: WorkspaceContext;
  id: string;
  entity: "contact" | "company";
  locale: string;
}) {
  const [db, t, common] = await Promise.all([
    createClient(),
    getTranslations("profileCustomFields"),
    getTranslations("common"),
  ]);
  const args = { p_org: ctx.organization.id, p_id: id, p_entity: entity };
  const [display, editor] = await Promise.all([
    db.rpc("workspace_profile_custom_fields", args),
    db.rpc("workspace_profile_custom_scalar_editor", args),
  ]);
  const rows = projected.safeParse(display.data ?? []);
  const editing = editorSchema.safeParse(editor.data ?? []);
  const editable = editing.success && !editor.error ? editing.data : [];
  const validated = rows.success
    ? rows.data.flatMap((row) => {
        const parsed = field.safeParse(row);
        return parsed.success ? [parsed.data] : [];
      })
    : [];
  const unavailable = Boolean(display.error || editor.error) || !rows.success || !editing.success;
  const culture = locale === "ar" ? "ar-AE" : "en-AE";
  const dates = new Intl.DateTimeFormat(culture, { dateStyle: "medium", timeZone: "UTC" });
  const number = new Intl.NumberFormat(culture);
  const list = new Intl.ListFormat(culture);
  const render = (row: (typeof validated)[number]): string | null => {
    const v = row.value;
    if (row.kind === "boolean") return typeof v === "boolean" ? common(v ? "yes" : "no") : null;
    if (row.kind === "number") return typeof v === "number" ? number.format(v) : null;
    if (row.kind === "currency")
      return typeof v === "number" ? formatCurrency(v, ctx.organization.currency, locale) : null;
    if (row.kind === "multiselect") return Array.isArray(v) ? list.format(v) : null;
    if (typeof v !== "string") return null;
    if (row.kind === "date") {
      const date = new Date(v + "T00:00:00Z");
      return Number.isNaN(date.valueOf()) ? null : dates.format(date);
    }
    return v;
  };
  const items = validated.slice(0, 40).flatMap((row) => {
    const value = render(row);
    return value === null
      ? []
      : [
          {
            label: locale === "ar" && row.labelAr?.trim() ? row.labelAr : row.label,
            value: <bdi className="break-words whitespace-pre-wrap">{value}</bdi>,
          },
        ];
  });
  if (!items.length && !editable.length && !unavailable) return null;
  return (
    <Card>
      <CardHeader title={t("title")} />
      <CardBody>
        {unavailable ? (
          <p role="alert" className="text-sm text-danger">
            {t("unavailable")}
          </p>
        ) : null}
        {items.length ? <DescriptionList columns={1} items={items} /> : null}
        {editable.length ? (
          <details className="mt-3 border-t border-border pt-3">
            <summary className="cursor-pointer text-sm font-semibold">{t("editText")}</summary>
            <p className="mt-2 text-xs text-muted">{t("editNote")}</p>
            {editable.map((row) => (
              <ProfileCustomTextForm
                key={row.key + row.revision + String(row.value)}
                entity={entity}
                id={id}
                fieldKey={row.key}
                label={locale === "ar" && row.labelAr?.trim() ? row.labelAr : row.label}
                required={row.required}
                value={row.value}
                kind={row.kind}
                options={row.options}
                revision={row.revision}
                currency={ctx.organization.currency}
              />
            ))}
          </details>
        ) : null}
        {validated.length > 40 ? <p className="mt-3 text-xs text-muted">{t("bounded")}</p> : null}
      </CardBody>
    </Card>
  );
}
