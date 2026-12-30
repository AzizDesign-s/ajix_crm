import { PageHeader } from "@/components/ui/page-header";
import { ChevronRight } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { z } from "zod";
import { Badge } from "@/components/ui/badge";
import { Card, CardHeader, CardBody } from "@/components/ui/card";
import { EmptyState, ErrorState, Alert } from "@/components/ui/feedback";
import { buttonClass } from "@/components/ui/button";
import { Disclosure } from "@/components/ui/disclosure";
import { FormField } from "@/components/ui/form-field";
import { Select } from "@/components/ui/select";
import { accessFieldName, permissionName } from "@/features/roles/access-names";
import { comparableRoles, compareRoleConfiguration } from "@/features/roles/workspace-role-comparison";
import { go } from "@/lib/auth/redirect";
import { getAccessSummary } from "@/lib/auth/session";
import { requirePermission } from "@/lib/auth/workspace";
import { first, type SearchParams } from "@/lib/list-params";
import { can } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";

const savedRole = z.object({
  id: z.uuid(),
  name: z.string(),
  rank: z.number(),
  is_superuser: z.boolean(),
  role_permissions: z.array(z.object({ permission_key: z.string(), scope: z.enum(["own", "team", "all"]) })),
  field_permissions: z.array(
    z.object({ entity: z.string(), field: z.string(), access: z.enum(["hidden", "read", "edit"]) }),
  ),
});
const selection = z.uuid();
type Row = { key: string; name: string; left: string; right: string; changed: boolean };

function Matrix({ rows, left, right, label }: { rows: Row[]; left: string; right: string; label: string }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead className="bg-surface-muted/50 text-muted">
          <tr>
            <th scope="col" className="px-4 py-2 text-start">
              {label}
            </th>
            <th scope="col" className="px-4 py-2 text-start">
              <bdi>{left}</bdi>
            </th>
            <th scope="col" className="px-4 py-2 text-start">
              <bdi>{right}</bdi>
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {rows.map((row) => (
            <tr key={row.key}>
              <th scope="row" className="w-1/2 px-4 py-2.5 text-start font-medium">
                <span className="block">{row.name}</span>
                <code dir="ltr" className="text-2xs font-normal break-all text-subtle">
                  {row.key}
                </code>
              </th>
              <td className="px-4 py-2">
                <Badge tone={row.changed ? "indigo" : "slate"}>{row.left}</Badge>
              </td>
              <td className="px-4 py-2">
                <Badge tone={row.changed ? "indigo" : "slate"}>{row.right}</Badge>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export async function generateMetadata() {
  const t = await getTranslations("workspaceRoleComparison");
  return { title: t("title") };
}

export default async function WorkspaceRoleComparison({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<SearchParams>;
}) {
  const ctx = await requirePermission("roles.read");
  if (!can(ctx, "roles.manage") || (await getAccessSummary())?.aal !== "aal2") return go("/unauthorized");
  const t = await getTranslations("workspaceRoleComparison");
  const access = await getTranslations("accessNames");
  const { locale } = await params;
  const raw = await searchParams;
  const left = selection.safeParse(first(raw.left)),
    right = selection.safeParse(first(raw.right));
  const showAll = first(raw.mode) === "all";
  const db = await createClient();
  const org = ctx.organization.id;
  const index = await db
    .from("organization_roles")
    .select("id,name,rank,is_superuser")
    .eq("organization_id", org)
    .order("rank", { ascending: false })
    .order("name");
  const roles = comparableRoles(index.data ?? [], ctx.role);
  const ids = new Set(roles.map((r) => r.id));
  const requested = Boolean(raw.left || raw.right);
  const valid = left.success && right.success && left.data !== right.data && ids.has(left.data) && ids.has(right.data);
  const options = roles.map(({ id, name }) => ({ value: id, label: name }));
  const detail = valid
    ? await Promise.all([
        db
          .from("organization_roles")
          .select(
            "id,name,rank,is_superuser,role_permissions(permission_key,scope),field_permissions(entity,field,access)",
          )
          .eq("organization_id", org)
          .in("id", [left.data, right.data]),
        db.from("permissions").select("key,module_key,supports_scope").order("sort_order").order("key"),
        db.from("modules").select("key,name,name_ar"),
      ])
    : null;
  const parsed = z.array(savedRole).length(2).safeParse(detail?.[0].data);
  // Reapply role rank after loading definitions so a concurrent role change never makes a newly ineligible role visible.
  const configs = parsed.success ? comparableRoles(parsed.data, ctx.role) : [];
  const a = configs.find((role) => left.success && role.id === left.data),
    b = configs.find((role) => right.success && role.id === right.data);
  const matrix =
    detail && detail.every((r) => !r.error) && a && b
      ? compareRoleConfiguration(a, b, detail[1].data ?? [], ctx.modules, !showAll)
      : null;
  const actionCount = matrix ? [...matrix.groups.values()].reduce((sum, group) => sum + group.actions.length, 0) : 0;
  const names = new Map(
    (detail?.[2].data ?? []).map((m) => [m.key, locale === "ar" && m.name_ar ? m.name_ar : m.name]),
  );
  return (
    <>
      <PageHeader title={t("title")} description={t("description")} />
      <Card className="mb-5">
        <CardHeader title={t("chooseRoles")} description={t("limits")} />
        <CardBody>
          {index.error ? (
            <ErrorState title={t("loadError")} />
          ) : roles.length < 2 ? (
            <EmptyState title={t("notEnough")} />
          ) : (
            <form method="get" className="grid items-end gap-4 sm:grid-cols-2 lg:grid-cols-[1fr_1fr_1fr_auto]">
              <FormField label={t("leftRole")} required className="min-w-0">
                <Select
                  name="left"
                  placeholder={t("choose")}
                  options={options}
                  defaultValue={left.success && ids.has(left.data) ? left.data : ""}
                />
              </FormField>
              <FormField label={t("rightRole")} required className="min-w-0">
                <Select
                  name="right"
                  placeholder={t("choose")}
                  options={options}
                  defaultValue={right.success && ids.has(right.data) ? right.data : ""}
                />
              </FormField>
              <FormField label={t("view")} className="min-w-0">
                <Select
                  name="mode"
                  defaultValue={showAll ? "all" : "diff"}
                  options={[
                    { value: "diff", label: t("differences") },
                    { value: "all", label: t("all") },
                  ]}
                />
              </FormField>
              <button className={buttonClass("primary")} type="submit">
                {t("compare")}
              </button>
            </form>
          )}
        </CardBody>
      </Card>
      {requested && !valid ? <Alert tone="warning">{t("invalid")}</Alert> : null}
      {valid && !matrix ? <ErrorState title={t("loadError")} /> : null}
      {matrix && a && b ? (
        <div className="space-y-5">
          <Card>
            <CardHeader
              title={t("orders")}
              description={showAll ? undefined : t("found", { actions: actionCount, fields: matrix.fields.length })}
            />
            <CardBody className="space-y-3">
              <dl className="grid gap-3 sm:grid-cols-2">
                {[a, b].map((r) => (
                  <div key={r.id} className="min-w-0 rounded-lg bg-surface-muted px-4 py-3">
                    <dt className="text-base font-semibold break-words">
                      <bdi>{r.name}</bdi>
                    </dt>
                    <dd className="text-sm text-muted">
                      {t("rank", { rank: r.rank })}
                      {r.is_superuser ? " · " + t("superuser") : ""}
                    </dd>
                  </div>
                ))}
              </dl>
              <Disclosure label={t("contextLabel")}>
                <p className="max-w-[70ch] text-sm text-muted">{t("context")}</p>
              </Disclosure>
            </CardBody>
          </Card>
          <Card>
            <CardHeader title={t("actions")} description={t("moduleNote")} />
            <CardBody className="space-y-2">
              {!matrix.groups.size ? (
                <EmptyState title={t("noActions")} />
              ) : (
                [...matrix.groups].map(([module, group]) => (
                  <details
                    key={module}
                    open={matrix.groups.size === 1}
                    className="group/module overflow-hidden rounded-lg border border-border"
                  >
                    <summary className="flex min-h-11 cursor-pointer flex-wrap items-center gap-2 px-4 py-3 text-sm font-semibold hover:bg-surface-muted">
                      <ChevronRight
                        aria-hidden
                        className="size-4 shrink-0 text-muted transition-transform group-open/module:rotate-90 rtl:rotate-180 rtl:group-open/module:rotate-90"
                      />
                      <bdi>{names.get(module) ?? module}</bdi>
                      {group.active ? null : <Badge tone="amber">{t("disabled")}</Badge>}
                      <span className="ms-auto text-13 font-normal text-muted">
                        {t("actionCount", { count: group.actions.length })}
                      </span>
                    </summary>
                    <Matrix
                      label={t("action")}
                      left={a.name}
                      right={b.name}
                      rows={group.actions.map((r) => ({
                        ...r,
                        name: permissionName(access, r.key),
                        left: t(`grant.${r.left}`),
                        right: t(`grant.${r.right}`),
                      }))}
                    />
                  </details>
                ))
              )}
            </CardBody>
          </Card>
          <Card>
            <CardHeader title={t("fields")} description={t("fieldNote")} />
            {matrix.fields.length ? (
              <Matrix
                label={t("field")}
                left={a.name}
                right={b.name}
                rows={matrix.fields.map((r) => ({
                  ...r,
                  name: accessFieldName(access, r.key),
                  left: t(`fieldAccess.${r.left}`),
                  right: t(`fieldAccess.${r.right}`),
                }))}
              />
            ) : (
              <CardBody>
                <EmptyState title={t("noFields")} />
              </CardBody>
            )}
          </Card>
        </div>
      ) : null}
    </>
  );
}
