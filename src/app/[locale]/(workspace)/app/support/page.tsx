import { getTranslations } from "next-intl/server";
import { RecordForm } from "@/components/forms/record-form";
import { StatusBadge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { createTicket } from "@/features/support/actions";
import { TicketThread } from "@/features/support/ticket-thread";
import { Link } from "@/i18n/navigation";
import { getWorkspace } from "@/lib/auth/workspace";
import { first, type SearchParams } from "@/lib/list-params";
import { createClient } from "@/lib/supabase/server";
import { formatDateTime } from "@/lib/utils";

export async function generateMetadata() {
  const t = await getTranslations("support");
  return { title: t("title") };
}

export default async function SupportPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<SearchParams>;
}) {
  const { locale } = await params;
  const ctx = await getWorkspace();
  const t = await getTranslations("support");
  const tc = await getTranslations("common");
  const tp = await getTranslations("priority");
  const sp = await searchParams;
  const ticketId = first(sp.ticket);
  const tz = ctx.organization.timezone;

  if (ticketId && /^[0-9a-f-]{36}$/.test(ticketId)) {
    return (
      <>
        <PageHeader
          title={t("title")}
          breadcrumbs={[{ label: t("title"), href: "/app/support" }, { label: t("ticketNumber") }]}
        />
        <TicketThread
          ticketId={ticketId}
          locale={locale}
          timezone={tz}
          messageLimit={Math.min(250, Math.max(50, Number.parseInt(first(sp.messages) ?? "50", 10) || 50))}
        />
      </>
    );
  }

  const supabase = await createClient();
  const { data: tickets } = await supabase
    .from("support_tickets")
    .select("id, ticket_number, subject, category, status, updated_at")
    .eq("organization_id", ctx.organization.id)
    .order("updated_at", { ascending: false })
    .limit(100);
  async function create(values: Record<string, unknown>) {
    "use server";
    return createTicket(values);
  }
  return (
    <>
      <PageHeader title={t("title")} />
      <div className="grid gap-4 xl:grid-cols-[1fr_420px]">
        <Card>
          <ul className="divide-y divide-border">
            {(tickets ?? []).length === 0 ? (
              <li className="px-5 py-10 text-center text-sm text-muted">{tc("noData")}</li>
            ) : null}
            {(tickets ?? []).map((tk) => (
              <li key={tk.id} className="flex items-center gap-3 px-5 py-3">
                <div className="min-w-0 flex-1">
                  <Link href={`/app/support?ticket=${tk.id}`} className="text-sm font-medium hover:underline">
                    {tk.subject}
                  </Link>
                  <p className="text-xs text-muted">
                    {tk.ticket_number} · {t(`categories.${tk.category}` as "categories.general")} ·{" "}
                    {formatDateTime(tk.updated_at, locale, tz)}
                  </p>
                </div>
                <StatusBadge
                  status={tk.status === "resolved" || tk.status === "closed" ? "completed" : "active"}
                  label={t(`statuses.${tk.status}` as "statuses.open")}
                />
              </li>
            ))}
          </ul>
        </Card>
        <RecordForm
          schema="supportTicket"
          sections={[
            {
              title: t("newTicket"),
              fields: [
                { name: "subject", label: t("subject"), required: true, span: 2 },
                {
                  name: "category",
                  label: t("category"),
                  type: "select",
                  required: true,
                  options: ["general", "billing", "technical", "account", "feature_request", "bug"].map((c) => ({
                    value: c,
                    label: t(`categories.${c}` as "categories.general"),
                  })),
                },
                {
                  name: "priority",
                  label: tc("priority"),
                  type: "select",
                  required: true,
                  options: [
                    { value: "low", label: tp("low") },
                    { value: "normal", label: tp("medium") },
                    { value: "high", label: tp("high") },
                    { value: "urgent", label: tp("urgent") },
                  ],
                },
                { name: "body", label: t("message"), type: "textarea", required: true, span: 2 },
              ],
            },
          ]}
          defaultValues={{ category: "general", priority: "normal" }}
          action={create}
          redirectTo="/app/support?ticket=:id"
          submitLabel={tc("submit")}
        />
      </div>
      <p className="mt-4 text-xs text-muted">
        {t("accessNote")}{" "}
        <Link href="/app/settings/support-access" className="text-primary hover:underline">
          {t("manageAccess")}
        </Link>
      </p>
    </>
  );
}
