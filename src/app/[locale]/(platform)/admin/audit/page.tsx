import { getTranslations } from "next-intl/server";
import { Pagination } from "@/components/data-table/pagination";
import { TableToolbar } from "@/components/data-table/table-toolbar";
import { Card } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { requirePlatform } from "@/lib/auth/platform";
import { escapeSearch, parseListParams, type SearchParams } from "@/lib/list-params";
import { createClient } from "@/lib/supabase/server";
import { formatDateTime } from "@/lib/utils";

export async function generateMetadata() {
  const t = await getTranslations("nav");
  return { title: t("audit") };
}

export default async function AuditPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<SearchParams>;
}) {
  const { locale } = await params;
  await requirePlatform("audit.read");
  const t = await getTranslations("admin");
  const tn = await getTranslations("nav");
  const tc = await getTranslations("common");
  const lp = parseListParams(await searchParams, {
    sortable: ["created_at"],
    defaultSort: "created_at",
    filters: ["scope", "actor_type"],
  });
  const supabase = await createClient();
  let query = supabase
    .from("audit_logs")
    .select(
      "id, scope, action, entity_type, summary, actor_id, actor_type, ip_address, created_at, organizations(name)",
      { count: "exact" },
    )
    .order("created_at", { ascending: false })
    .range(lp.from, lp.to);
  if (lp.filters.scope) query = query.eq("scope", lp.filters.scope);
  if (lp.filters.actor_type) query = query.eq("actor_type", lp.filters.actor_type);
  if (lp.q) query = query.ilike("action", `%${escapeSearch(lp.q)}%`);
  const { data, count } = await query;
  const actorIds = [...new Set((data ?? []).map((l) => l.actor_id).filter(Boolean))] as string[];
  const { data: actors } = actorIds.length
    ? await supabase.from("profiles").select("id, email").in("id", actorIds)
    : { data: [] };
  const actor = new Map((actors ?? []).map((a) => [a.id, a.email]));
  return (
    <>
      <PageHeader title={tn("audit")} description={t("auditAppendOnly")} />
      <TableToolbar
        filters={[
          {
            key: "scope",
            label: t("auditScope"),
            options: [
              { value: "platform", label: "platform" },
              { value: "organization", label: "organization" },
            ],
          },
          {
            key: "actor_type",
            label: t("actor"),
            options: ["user", "platform", "support", "system", "integration"].map((a) => ({ value: a, label: a })),
          },
        ]}
      />
      <Card>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-surface-muted/60 text-xs text-muted">
              <tr>
                <th scope="col" className="px-4 py-2 text-start font-medium">
                  {tc("date")}
                </th>
                <th scope="col" className="px-4 py-2 text-start font-medium">
                  {t("actor")}
                </th>
                <th scope="col" className="px-4 py-2 text-start font-medium">
                  {t("action")}
                </th>
                <th scope="col" className="px-4 py-2 text-start font-medium">
                  {t("organization")}
                </th>
                <th scope="col" className="px-4 py-2 text-start font-medium">
                  {t("changes")}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {(data ?? []).map((l) => (
                <tr key={l.id}>
                  <td className="px-4 py-2 text-xs whitespace-nowrap text-muted">
                    {formatDateTime(l.created_at, locale)}
                  </td>
                  <td className="px-4 py-2 text-xs">
                    {l.actor_id ? (actor.get(l.actor_id) ?? l.actor_type) : l.actor_type}
                  </td>
                  <td className="px-4 py-2 font-mono text-xs">{l.action}</td>
                  <td className="px-4 py-2 text-xs">
                    {(l.organizations as unknown as { name: string } | null)?.name ?? "—"}
                  </td>
                  <td className="max-w-sm truncate px-4 py-2 text-xs text-muted">{l.summary ?? l.entity_type}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <Pagination page={lp.page} pageSize={lp.pageSize} total={count ?? 0} />
      </Card>
    </>
  );
}
