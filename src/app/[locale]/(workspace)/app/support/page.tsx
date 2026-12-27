import { BookOpen } from "lucide-react";
import { buttonClass } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import {
  supportDraftCategory,
  supportTicketListParams,
  supportTicketListHref,
  ticketPageSize,
  ticketStatuses,
  ticketCategories,
  ticketPriorities,
} from "@/features/support/workspace-ticket-list-model";
import { OptimusCommercialHeader } from "@/features/platform/optimus-commercial-ui";
import { getTranslations } from "next-intl/server";
import { RecordForm } from "@/components/forms/record-form";
import { StatusBadge } from "@/components/ui/badge";
import { OptimusTable } from "@/components/platform/optimus-table";
import { ErrorState } from "@/components/ui/feedback";

import { createTicket } from "@/features/support/actions";
import { TicketThread } from "@/features/support/ticket-thread";
import { Link } from "@/i18n/navigation";
import { canWrite } from "@/lib/permissions";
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
  const help = await getTranslations("workspaceHelp");
  const tp = await getTranslations("priority");
  const sp = await searchParams;
  const ticketId = first(sp.ticket);
  const list = supportTicketListParams(sp);
  const listHref = supportTicketListHref(list);
  const tz = ctx.organization.timezone;

  if (ticketId && /^[0-9a-f-]{36}$/.test(ticketId)) {
    return (
      <>
        <OptimusCommercialHeader
          list
          area="support"
          title={t("title")}
          breadcrumbs={[{ label: t("title"), href: listHref }, { label: t("ticketNumber") }]}
        />
        <TicketThread
          workspace={{
            organization: ctx.organization.id,
            user: ctx.userId,
            canManage: canWrite(ctx, "settings.manage"),
            writable: ctx.accessLevel === "write",
          }}
          threadParams={sp}
          backHref={listHref}
          ticketId={ticketId}
          locale={locale}
          timezone={tz}
          messageLimit={Math.min(250, Math.max(50, Number.parseInt(first(sp.messages) ?? "50", 10) || 50))}
        />
      </>
    );
  }

  const supabase = await createClient();
  const errors = await getTranslations("errors");
  let ticketQuery = supabase
    .from("support_tickets")
    .select("id, ticket_number, subject, category, priority, status, updated_at")
    .eq("organization_id", ctx.organization.id)
    .order("updated_at", { ascending: false })
    .order("id", { ascending: false });
  if (list.status) ticketQuery = ticketQuery.eq("status", list.status);
  if (list.category) ticketQuery = ticketQuery.eq("category", list.category);
  if (list.priority) ticketQuery = ticketQuery.eq("priority", list.priority);
  const { data: tickets, error } = await ticketQuery.range(list.from, list.to);
  async function create(values: Record<string, unknown>) {
    "use server";
    return createTicket(values);
  }
  return (
    <>
      <OptimusCommercialHeader
        list
        area="support"
        title={t("title")}
        actions={
          <Link href="/app/help" className={buttonClass("outline", "sm")}>
            <BookOpen aria-hidden />
            {help("title")}
          </Link>
        }
      />
      <div className="grid min-w-0 gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,26rem)]">
        <div className="min-w-0">
          {error ? (
            <ErrorState title={errors("errorTitle")} body={errors("errorBody")} />
          ) : (
            <OptimusTable
              adjustable
              id="workspace-support"
              toolbar={
                <form className="flex flex-wrap items-end gap-3" method="get">
                  <label className="min-w-32 flex-1 space-y-1 text-xs font-medium">
                    {tc("status")}
                    <Select
                      name="status"
                      defaultValue={list.status ?? ""}
                      placeholder={tc("all")}
                      options={ticketStatuses.map((value) => ({ value, label: t(`statuses.${value}`) }))}
                    />
                  </label>
                  <label className="min-w-32 flex-1 space-y-1 text-xs font-medium">
                    {t("category")}
                    <Select
                      name="category"
                      defaultValue={list.category ?? ""}
                      placeholder={tc("all")}
                      options={ticketCategories.map((value) => ({ value, label: t(`categories.${value}`) }))}
                    />
                  </label>
                  <label className="min-w-32 flex-1 space-y-1 text-xs font-medium">
                    {tc("priority")}
                    <Select
                      name="priority"
                      defaultValue={list.priority ?? ""}
                      placeholder={tc("all")}
                      options={ticketPriorities.map((value) => ({
                        value,
                        label: tp(value === "normal" ? "medium" : value),
                      }))}
                    />
                  </label>
                  <button type="submit" className={buttonClass("primary")}>
                    {tc("apply")}
                  </button>
                  <Link href="/app/support" className={buttonClass("outline")}>
                    {tc("clearFilters")}
                  </Link>
                </form>
              }
              footer={
                <nav className="flex flex-wrap items-center gap-2" aria-label={tc("actions")}>
                  {list.page > 1 && (
                    <Link className={buttonClass("outline", "sm")} href={supportTicketListHref(list, list.page - 1)}>
                      {tc("previous")}
                    </Link>
                  )}
                  {(tickets?.length ?? 0) > ticketPageSize && list.page < 10000 && (
                    <Link className={buttonClass("outline", "sm")} href={supportTicketListHref(list, list.page + 1)}>
                      {tc("next")}
                    </Link>
                  )}
                </nav>
              }
              labels={{
                empty: tc("noData"),
                columns: locale === "ar" ? "الأعمدة" : "Columns",
                reset: locale === "ar" ? "إعادة ضبط الأعمدة" : "Reset columns",
              }}
              columns={[
                { key: "subject", label: t("subject"), required: true },
                { key: "category", label: t("category") },
                { key: "priority", label: tc("priority") },
                { key: "updated", label: tc("date") },
                { key: "status", label: tc("status") },
              ]}
              rows={(tickets ?? []).slice(0, ticketPageSize).map((tk) => ({
                key: tk.id,
                cells: {
                  subject: (
                    <div className="max-w-sm whitespace-normal">
                      <Link
                        href={listHref + (listHref.includes("?") ? "&" : "?") + "ticket=" + tk.id}
                        className="font-medium break-words hover:underline"
                      >
                        {tk.subject}
                      </Link>
                      <p className="mt-1 text-xs text-muted">{tk.ticket_number}</p>
                    </div>
                  ),
                  category: t(`categories.${tk.category}` as "categories.general"),
                  priority: tp(tk.priority === "normal" ? "medium" : tk.priority),
                  updated: <time dateTime={tk.updated_at}>{formatDateTime(tk.updated_at, locale, tz)}</time>,
                  status: (
                    <StatusBadge
                      status={tk.status === "resolved" || tk.status === "closed" ? "completed" : "active"}
                      label={t(`statuses.${tk.status}` as "statuses.open")}
                    />
                  ),
                },
              }))}
            />
          )}
        </div>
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
          defaultValues={{
            category: supportDraftCategory(first(sp.new), list.category),
            priority: "normal",
          }}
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
