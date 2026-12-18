import { getTranslations } from "next-intl/server";
import { RecordForm } from "@/components/forms/record-form";
import { StatusBadge } from "@/components/ui/badge";
import { Card, CardHeader } from "@/components/ui/card";
import { LinkTabs, PageHeader } from "@/components/ui/page-header";
import { integrations } from "@/config/server-env";
import { memberNameMap } from "@/features/crm/lookups";
import { saveEmailTemplate } from "@/features/communication/actions";
import { ComposeEmail, DeleteTemplateButton } from "@/features/communication/components";
import { Link } from "@/i18n/navigation";
import { requirePermission } from "@/lib/auth/workspace";
import { first, type SearchParams } from "@/lib/list-params";
import { can, canWrite } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { formatDateTime } from "@/lib/utils";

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
  const tab = first(sp.tab) ?? "compose";
  const editId = first(sp.template);
  const supabase = await createClient();
  const orgId = ctx.organization.id;

  const tabs = [
    { key: "compose", label: t("compose"), href: "/app/communication" },
    { key: "templates", label: t("templates"), href: "/app/communication?tab=templates" },
    { key: "log", label: t("log"), href: "/app/communication?tab=log" },
  ];

  let content: React.ReactNode = null;
  if (tab === "compose") {
    const [{ data: templates }, { data: leads }, { data: contacts }] = await Promise.all([
      supabase
        .from("email_templates")
        .select("id, name, subject, body")
        .eq("organization_id", orgId)
        .eq("is_active", true)
        .order("name"),
      supabase
        .from("leads")
        .select("id, full_name, email")
        .eq("organization_id", orgId)
        .not("email", "is", null)
        .is("deleted_at", null)
        .order("updated_at", { ascending: false })
        .limit(200),
      supabase
        .from("contacts")
        .select("id, full_name, email")
        .eq("organization_id", orgId)
        .not("email", "is", null)
        .eq("do_not_contact", false)
        .is("deleted_at", null)
        .order("updated_at", { ascending: false })
        .limit(200),
    ]);
    content = (
      <ComposeEmail
        templates={templates ?? []}
        emailConfigured={integrations.email}
        canSend={canWrite(ctx, "communication.send")}
        recipients={[
          ...(contacts ?? []).map((c) => ({
            value: `c:${c.id}`,
            label: `${c.full_name} · ${c.email}`,
            email: c.email!,
            kind: "contact" as const,
          })),
          ...(leads ?? []).map((l) => ({
            value: `l:${l.id}`,
            label: `${l.full_name} · ${l.email}`,
            email: l.email!,
            kind: "lead" as const,
          })),
        ]}
      />
    );
  } else if (tab === "templates") {
    const { data: templates } = await supabase
      .from("email_templates")
      .select("id, name, category, subject, body, updated_at")
      .eq("organization_id", orgId)
      .order("name");
    const editing = editId === "new" ? {} : (templates ?? []).find((x) => x.id === editId);
    async function save(values: Record<string, unknown>) {
      "use server";
      return saveEmailTemplate(values, editId && editId !== "new" ? editId : undefined);
    }
    content = (
      <div className="grid gap-4 lg:grid-cols-[1fr_1.2fr]">
        <Card>
          <CardHeader
            title={t("templates")}
            actions={
              can(ctx, "communication.manage") ? (
                <Link
                  href="/app/communication?tab=templates&template=new"
                  className="text-xs text-primary hover:underline"
                >
                  + {t("newTemplate")}
                </Link>
              ) : undefined
            }
          />
          <ul className="divide-y divide-border">
            {(templates ?? []).length === 0 ? <li className="px-5 py-8 text-center text-sm text-muted">—</li> : null}
            {(templates ?? []).map((x) => (
              <li key={x.id} className="flex items-center gap-2 px-5 py-3">
                <Link href={`/app/communication?tab=templates&template=${x.id}`} className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{x.name}</p>
                  <p className="truncate text-xs text-muted">{x.subject}</p>
                </Link>
                {can(ctx, "communication.manage") ? <DeleteTemplateButton id={x.id} /> : null}
              </li>
            ))}
          </ul>
        </Card>
        {editing && can(ctx, "communication.manage") ? (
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
                    options: ["general", "follow_up", "quotation", "welcome", "other"].map((c) => ({
                      value: c,
                      label: c.replace("_", " "),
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
  } else {
    const [{ data: logs }, names] = await Promise.all([
      supabase
        .from("email_logs")
        .select("id, to_email, subject, status, error, created_at, sent_by")
        .eq("organization_id", orgId)
        .order("created_at", { ascending: false })
        .limit(100),
      memberNameMap(orgId),
    ]);
    content = (
      <Card>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-surface-muted/60 text-xs text-muted">
              <tr>
                <th scope="col" className="px-4 py-2 text-start font-medium">
                  {tc("date")}
                </th>
                <th scope="col" className="px-4 py-2 text-start font-medium">
                  {t("to")}
                </th>
                <th scope="col" className="px-4 py-2 text-start font-medium">
                  {t("subject")}
                </th>
                <th scope="col" className="px-4 py-2 text-start font-medium">
                  {tc("status")}
                </th>
                <th scope="col" className="px-4 py-2 text-start font-medium">
                  {tc("owner")}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {(logs ?? []).length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-10 text-center text-muted">
                    —
                  </td>
                </tr>
              ) : null}
              {(logs ?? []).map((l) => (
                <tr key={l.id}>
                  <td className="px-4 py-2 whitespace-nowrap text-muted">
                    {formatDateTime(l.created_at, locale, ctx.organization.timezone)}
                  </td>
                  <td className="px-4 py-2" dir="ltr">
                    {l.to_email}
                  </td>
                  <td className="max-w-64 truncate px-4 py-2">{l.subject}</td>
                  <td className="px-4 py-2">
                    <StatusBadge
                      status={
                        l.status === "sent" ? "succeeded" : l.status === "not_configured" ? "not_configured" : "failed"
                      }
                      label={
                        l.status === "sent"
                          ? t("sent")
                          : l.status === "not_configured"
                            ? t("notConfiguredStatus")
                            : t("failed")
                      }
                    />
                  </td>
                  <td className="px-4 py-2">{l.sent_by ? names.get(l.sent_by) : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    );
  }

  return (
    <>
      <PageHeader title={t("title")} description={t("whatsappManual")} />
      <LinkTabs active={tab} tabs={tabs} />
      {content}
    </>
  );
}
