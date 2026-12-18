import { getTranslations } from "next-intl/server";
import { TableToolbar } from "@/components/data-table/table-toolbar";
import { StatusBadge } from "@/components/ui/badge";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { LinkTabs, PageHeader } from "@/components/ui/page-header";
import { SupportAccessRequestForm } from "@/features/platform/components";
import { RevokeGrantButton, TicketControls } from "@/features/support/components";
import { TicketThread } from "@/features/support/ticket-thread";
import { Link } from "@/i18n/navigation";
import { requirePlatform } from "@/lib/auth/platform";
import { first, type SearchParams } from "@/lib/list-params";
import { canPlatform } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { formatDateTime } from "@/lib/utils";

export async function generateMetadata() {
  const t = await getTranslations("nav");
  return { title: t("supportDesk") };
}

export default async function SupportDeskPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<SearchParams>;
}) {
  const { locale } = await params;
  const access = await requirePlatform("support.read");
  const t = await getTranslations("support");
  const tn = await getTranslations("nav");
  const tc = await getTranslations("common");
  const ts = await getTranslations("settings");
  const sp = await searchParams;
  const ticketId = first(sp.ticket);
  const tab = first(sp.tab) === "access" ? "access" : "tickets";
  const supabase = await createClient();

  if (ticketId && /^[0-9a-f-]{36}$/.test(ticketId)) {
    const { data: ticket } = await supabase
      .from("support_tickets")
      .select("id, organization_id, status, priority, assigned_to")
      .eq("id", ticketId)
      .maybeSingle();
    const [{ data: staff }, { data: modules }] = await Promise.all([
      supabase.from("platform_users").select("user_id").eq("status", "active"),
      supabase.from("modules").select("key, name").neq("category", "system").order("sort_order"),
    ]);
    const staffIds = (staff ?? []).map((s) => s.user_id);
    const { data: profiles } = staffIds.length
      ? await supabase.from("profiles").select("id, full_name, email").in("id", staffIds)
      : { data: [] };
    const aside = ticket ? (
      <div className="space-y-4">
        {canPlatform(access, "support.manage") ? (
          <Card>
            <CardBody>
              <TicketControls
                ticketId={ticket.id}
                status={ticket.status}
                priority={ticket.priority}
                assignedTo={ticket.assigned_to}
                staff={(profiles ?? []).map((p) => ({ value: p.id, label: p.full_name ?? p.email }))}
              />
            </CardBody>
          </Card>
        ) : null}
        {ticket.organization_id && canPlatform(access, "support.access_customer_data") ? (
          <Card>
            <CardHeader title={t("requestAccess")} description={ts("supportAccessIntro")} />
            <CardBody>
              <SupportAccessRequestForm
                orgId={ticket.organization_id}
                ticketId={ticket.id}
                modules={[
                  { value: "settings", label: tn("settings") },
                  ...(modules ?? []).map((m) => ({ value: m.key, label: m.name })),
                ]}
              />
            </CardBody>
          </Card>
        ) : null}
      </div>
    ) : null;
    return (
      <>
        <PageHeader
          title={tn("supportDesk")}
          breadcrumbs={[{ label: tn("supportDesk"), href: "/admin/support" }, { label: t("ticketNumber") }]}
        />
        <TicketThread ticketId={ticketId} locale={locale} staffView aside={aside} />
      </>
    );
  }

  const tabs = (
    <LinkTabs
      active={tab}
      tabs={[
        { key: "tickets", label: tn("supportDesk"), href: "/admin/support" },
        { key: "access", label: ts("supportAccess"), href: "/admin/support?tab=access" },
      ]}
    />
  );

  if (tab === "access") {
    const { data: grants } = await supabase
      .from("support_access_grants")
      .select("id, organization_id, reason, module_scope, status, expires_at, created_at, organizations(name)")
      .order("created_at", { ascending: false })
      .limit(100);
    return (
      <>
        <PageHeader title={tn("supportDesk")} />
        {tabs}
        <Card>
          <ul className="divide-y divide-border">
            {(grants ?? []).length === 0 ? (
              <li className="px-5 py-10 text-center text-sm text-muted">{tc("noData")}</li>
            ) : null}
            {(grants ?? []).map((g) => (
              <li key={g.id} className="flex flex-wrap items-center gap-3 px-5 py-3 text-sm">
                <div className="min-w-0 flex-1">
                  <p className="font-medium">
                    {(g.organizations as unknown as { name: string } | null)?.name} · {g.reason}
                  </p>
                  <p className="text-xs text-muted">
                    {(g.module_scope as string[]).join(", ")} · {formatDateTime(g.created_at, locale)}
                    {g.expires_at ? ` → ${formatDateTime(g.expires_at, locale)}` : ""}
                  </p>
                </div>
                <StatusBadge status={g.status} label={g.status} />
                {g.status === "approved" || g.status === "pending" ? <RevokeGrantButton id={g.id} /> : null}
              </li>
            ))}
          </ul>
        </Card>
      </>
    );
  }

  const status = first(sp.status);
  let query = supabase
    .from("support_tickets")
    .select("id, ticket_number, subject, category, priority, status, updated_at, organizations(name)")
    .order("updated_at", { ascending: false })
    .limit(200);
  if (status && /^[a-z_]+$/.test(status)) query = query.eq("status", status);
  else query = query.in("status", ["open", "in_progress", "waiting_on_customer"]);
  const { data: tickets } = await query;
  return (
    <>
      <PageHeader title={tn("supportDesk")} />
      {tabs}
      <TableToolbar
        searchable={false}
        filters={[
          {
            key: "status",
            label: tc("status"),
            options: ["open", "in_progress", "waiting_on_customer", "resolved", "closed"].map((s) => ({
              value: s,
              label: t(`statuses.${s}` as "statuses.open"),
            })),
          },
        ]}
      />
      <Card>
        <ul className="divide-y divide-border">
          {(tickets ?? []).length === 0 ? (
            <li className="px-5 py-10 text-center text-sm text-muted">{tc("noData")}</li>
          ) : null}
          {(tickets ?? []).map((tk) => (
            <li key={tk.id} className="flex items-center gap-3 px-5 py-3">
              <div className="min-w-0 flex-1">
                <Link href={`/admin/support?ticket=${tk.id}`} className="text-sm font-medium hover:underline">
                  {tk.subject}
                </Link>
                <p className="text-xs text-muted">
                  {tk.ticket_number} · {(tk.organizations as unknown as { name: string } | null)?.name ?? "—"} ·{" "}
                  {t(`categories.${tk.category}` as "categories.general")} · {tk.priority} ·{" "}
                  {formatDateTime(tk.updated_at, locale)}
                </p>
              </div>
              <StatusBadge
                status={
                  tk.status === "resolved" || tk.status === "closed"
                    ? "completed"
                    : tk.status === "waiting_on_customer"
                      ? "pending"
                      : "active"
                }
                label={t(`statuses.${tk.status}` as "statuses.open")}
              />
            </li>
          ))}
        </ul>
      </Card>
    </>
  );
}
