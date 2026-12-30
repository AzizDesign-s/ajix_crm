import { AdminListToolbar } from "@/components/platform/admin-list-controls";
import { emailHistoryFilters, filterEmailHistory } from "@/features/communication/email-history-filter-model";
import { OptimusTable } from "@/components/platform/optimus-table";
import { Alert, EmptyState, ErrorState } from "@/components/ui/feedback";
import { getTranslations } from "next-intl/server";
import { RecordForm } from "@/components/forms/record-form";
import { Mail, Plus } from "lucide-react";
import { buttonClass } from "@/components/ui/button";
import { Badge, StatusBadge } from "@/components/ui/badge";
import { Card, CardHeader } from "@/components/ui/card";
import { PageHeader, LinkTabs } from "@/components/ui/page-header";
import { integrations } from "@/config/server-env";
import { memberNameMap } from "@/features/crm/lookups";
import { emailHistoryEntries, emailRecipientOptions } from "@/features/communication/email-recipient-model";
import { CallHistory } from "@/features/communication/call-history";
import { normalizeCommunicationTab } from "@/features/communication/call-history-model";
import { saveEmailTemplate } from "@/features/communication/actions";
import { requestedLinkedRecipient } from "@/features/communication/linked-compose-model";
import { ComposeEmail, DeleteTemplateButton } from "@/features/communication/components";
import { SubmissionStatusPanel } from "@/features/communication/submission-status-panel";
import { Link } from "@/i18n/navigation";
import { requirePermission } from "@/lib/auth/workspace";
import { first, type SearchParams } from "@/lib/list-params";
import { can, canWrite } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { cn, formatDateTime } from "@/lib/utils";

export async function generateMetadata() {
  const t = await getTranslations("communication");
  return { title: t("title") };
}

export default async function CommunicationPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<SearchParams>;
}) {
  const { locale } = await params;
  const ctx = await requirePermission("communication.read");
  const t = await getTranslations("communication");
  const tc = await getTranslations("common");
  const sp = await searchParams;
  const allowCalls = can(ctx, "activities.read");
  const tab = normalizeCommunicationTab(first(sp.tab), allowCalls);
  const editId = first(sp.template);
  const supabase = await createClient();
  const orgId = ctx.organization.id;

  const tabs = [
    { key: "compose", label: t("compose"), href: "/app/communication" },
    { key: "templates", label: t("templates"), href: "/app/communication?tab=templates" },
    { key: "log", label: t("log"), href: "/app/communication?tab=log" },
    ...(allowCalls ? [{ key: "calls", label: t("callHistory"), href: "/app/communication?tab=calls" }] : []),
  ];

  let content: React.ReactNode = null;
  if (tab === "compose") {
    const canSend = canWrite(ctx, "communication.send");
    const [{ data: templates }, choices] = await Promise.all([
      supabase
        .from("email_templates")
        .select("id, name, subject, body")
        .eq("organization_id", orgId)
        .eq("is_active", true)
        .order("name"),
      canSend
        ? supabase.rpc("workspace_email_recipient_options", { p_org: orgId })
        : Promise.resolve({ data: [], error: null }),
    ]);
    const list = emailRecipientOptions.safeParse(choices.data ?? []);
    const recipients =
      !choices.error && list.success
        ? list.data.map((row) => ({
            value: (row.kind === "lead" ? "l:" : "c:") + row.id,
            label: row.name + " · " + row.email,
            email: row.email,
            kind: row.kind,
          }))
        : [];
    const linked = requestedLinkedRecipient(first(sp.recipient), recipients);
    content = (
      <div className="space-y-4">
        {linked.unavailable && <Alert tone="warning">{t("linkedRecipientUnavailable")}</Alert>}
        <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-[minmax(0,1fr)_22rem]">
          <ComposeEmail
            key={linked.selected || "manual"}
            templates={templates ?? []}
            emailConfigured={integrations.email && integrations.serviceRole}
            canSend={canSend}
            recipients={recipients}
            initialRecipient={linked.selected}
          />
          {canSend ? (
            <SubmissionStatusPanel
              key={orgId}
              scope="direct"
              workspaceId={orgId}
              timezone={ctx.organization.timezone}
            />
          ) : null}
        </div>
      </div>
    );
  } else if (tab === "templates") {
    const { data: templates } = await supabase
      .from("email_templates")
      .select("id, name, category, subject, body, updated_at")
      .eq("organization_id", orgId)
      .order("name");
    const editing = editId === "new" ? {} : (templates ?? []).find((x) => x.id === editId);
    const manage = can(ctx, "communication.manage");
    async function save(values: Record<string, unknown>) {
      "use server";
      return saveEmailTemplate(values, editId && editId !== "new" ? editId : undefined);
    }
    content = (
      <div
        className={cn(
          "grid min-w-0 grid-cols-1 items-start gap-4",
          editing && manage && "lg:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)]",
        )}
      >
        <Card className={cn(editing && manage && "max-lg:order-last")}>
          <CardHeader
            title={t("templates")}
            actions={
              manage ? (
                <Link href="/app/communication?tab=templates&template=new" className={buttonClass("primary", "sm")}>
                  <Plus aria-hidden />
                  {t("newTemplate")}
                </Link>
              ) : undefined
            }
          />
          {(templates ?? []).length === 0 ? <EmptyState title={t("noTemplates")} body={t("noTemplatesBody")} /> : null}
          <ul className="divide-y divide-border">
            {(templates ?? []).map((x) => (
              <li
                key={x.id}
                className={cn(
                  "flex items-center gap-2 pe-3 transition-colors hover:bg-surface-muted/50",
                  x.id === editId && "bg-surface-muted",
                )}
              >
                <Link
                  href={`/app/communication?tab=templates&template=${x.id}`}
                  aria-current={x.id === editId ? "true" : undefined}
                  className="flex min-w-0 flex-1 items-center gap-3 px-4 py-3 sm:px-5"
                >
                  <span
                    aria-hidden
                    className="grid size-9 shrink-0 place-items-center rounded-lg bg-surface-sunken text-muted [&_svg]:size-4"
                  >
                    <Mail />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium">
                      <bdi className="inline-block max-w-full truncate align-bottom">{x.name}</bdi>
                    </span>
                    <span className="block truncate text-xs text-muted">
                      <bdi className="inline-block max-w-full truncate align-bottom">{x.subject}</bdi>
                    </span>
                  </span>
                  <Badge>{t(`templateTypes.${x.category}` as "templateTypes.general")}</Badge>
                </Link>
                {manage ? <DeleteTemplateButton id={x.id} /> : null}
              </li>
            ))}
          </ul>
        </Card>
        {editing && manage ? (
          <RecordForm
            key={editId}
            schema="emailTemplate"
            sections={[
              {
                title: editId === "new" ? t("newTemplate") : tc("edit"),
                fields: [
                  { name: "name", label: tc("name"), required: true },
                  {
                    name: "category",
                    label: tc("type"),
                    type: "select",
                    required: true,
                    options: (["general", "follow_up", "quotation", "welcome", "other"] as const).map((c) => ({
                      value: c,
                      label: t(`templateTypes.${c}`),
                    })),
                  },
                  { name: "subject", label: t("subject"), required: true, span: 2 },
                  {
                    name: "body",
                    label: t("body"),
                    type: "textarea",
                    required: true,
                    span: 2,
                    hint: `${t("variablesHint")} {{first_name}} {{full_name}} {{company}} {{sender_name}} {{organization}}`,
                  },
                ],
              },
            ]}
            defaultValues={{ category: "general", ...editing }}
            action={save}
            submitLabel={tc("save")}
            redirectTo="/app/communication?tab=templates"
          />
        ) : null}
      </div>
    );
  } else if (tab === "calls") {
    content = <CallHistory ctx={ctx} params={sp} locale={locale} />;
  } else {
    const [{ data: history, error }, names] = await Promise.all([
      supabase.rpc("workspace_email_history", { p_org: orgId }),
      memberNameMap(orgId),
    ]);
    const logs = emailHistoryEntries.safeParse(history);
    const filtered = filterEmailHistory(logs.success ? logs.data : [], first(sp.q), first(sp.emailStatus));
    const historyCopy = await getTranslations("workspaceEmailHistory");
    const errors = await getTranslations("errors");
    content =
      error || !logs.success ? (
        <ErrorState title={errors("errorTitle")} body={errors("errorBody")} />
      ) : (
        <section aria-label={t("log")}>
          <p className="mb-4 text-sm text-muted">{historyCopy("scope")}</p>
          <OptimusTable
            adjustable
            allowCards
            id="workspace-communication-log"
            emptyState={<EmptyState title={tc("noData")} />}
            toolbar={
              <AdminListToolbar
                searchPlaceholder={historyCopy("search")}
                resultCount={filtered.length}
                filters={[
                  {
                    key: "emailStatus",
                    label: tc("status"),
                    options: emailHistoryFilters.map((value) => ({ value, label: historyCopy(value) })),
                  },
                ]}
              />
            }
            labels={{
              empty: tc("noData"),
              columns: locale === "ar" ? "الأعمدة" : "Columns",
              reset: locale === "ar" ? "إعادة ضبط الأعمدة" : "Reset columns",
            }}
            columns={[
              { key: "subject", label: t("subject"), required: true },
              { key: "date", label: tc("date") },
              { key: "to", label: t("to") },
              { key: "status", label: tc("status") },
              { key: "owner", label: tc("owner") },
            ]}
            rows={filtered.map((l) => ({
              key: l.id,
              cells: {
                subject: (
                  <span dir="auto" className="block max-w-sm font-medium break-words whitespace-normal">
                    {l.subject}
                  </span>
                ),
                date: (
                  <time dateTime={l.created_at}>{formatDateTime(l.created_at, locale, ctx.organization.timezone)}</time>
                ),
                to: <bdi dir="ltr">{l.to_email}</bdi>,
                status: (
                  <StatusBadge
                    status={
                      l.status === "sent"
                        ? "succeeded"
                        : l.status === "not_configured"
                          ? "not_configured"
                          : l.status === "unknown" || l.status === "queued"
                            ? "pending"
                            : "failed"
                    }
                    label={
                      l.status === "sent"
                        ? t("providerAcceptedStatus")
                        : l.status === "not_configured"
                          ? t("notConfiguredStatus")
                          : l.status === "unknown" || l.status === "queued"
                            ? t("submissionUnknownStatus")
                            : t("failed")
                    }
                  />
                ),
                owner: (l.sent_by && names.get(l.sent_by)) || "—",
              },
            }))}
          />
        </section>
      );
  }

  return (
    <>
      <PageHeader title={t("title")} description={t("description")} />
      <LinkTabs active={tab} tabs={tabs} />
      {content}
    </>
  );
}
