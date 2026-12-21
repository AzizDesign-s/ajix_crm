import { WorkspaceDirectoryFrame } from "@/features/crm/workspace-directory-frame";
import { Mail, MessageCircle, Phone } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { RecordHeaderActions } from "@/components/shared/record-header-actions";
import { ActivitiesPanel, AttachmentsPanel, NotesCard, Timeline } from "@/components/shared/record-panels";
import { Badge, StatusBadge } from "@/components/ui/badge";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { DescriptionList } from "@/components/ui/page-header";
import { getCustomFields, memberNameMap } from "@/features/crm/lookups";
import { loadRecordPanels } from "@/features/records/queries";
import { recordRecentlyViewed } from "@/features/shell/actions";
import { Link } from "@/i18n/navigation";
import { requirePermission } from "@/lib/auth/workspace";
import { canActOnRecord, canWrite, fieldAccess, hasModule } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { formatCurrency, formatDateTime, whatsappLink } from "@/lib/utils";

export default async function ContactDetailPage({ params }: { params: Promise<{ locale: string; id: string }> }) {
  const { locale, id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const ctx = await requirePermission("contacts.read");
  const t = await getTranslations("contacts");
  const tc = await getTranslations("common");
  const tn = await getTranslations("nav");
  const tq = await getTranslations("quotations");
  const supabase = await createClient();
  const { data: contact } = await supabase
    .from("contacts")
    .select("*, companies(id, name)")
    .eq("id", id)
    .is("deleted_at", null)
    .maybeSingle();
  if (!contact) notFound();
  const orgId = ctx.organization.id;
  const [names, panels, deals, quotes, fav, customDefs] = await Promise.all([
    memberNameMap(orgId),
    loadRecordPanels(orgId, "contacts", "contact_id", id),
    hasModule(ctx, "deals")
      ? supabase
          .from("deals")
          .select("id, name, status, value, currency, expected_close_date")
          .eq("contact_id", id)
          .is("deleted_at", null)
          .order("created_at", { ascending: false })
      : Promise.resolve({ data: [] }),
    hasModule(ctx, "quotations")
      ? supabase
          .from("quotations")
          .select("id, quote_number, title, internal_status, customer_status")
          .eq("contact_id", id)
          .is("deleted_at", null)
          .order("created_at", { ascending: false })
      : Promise.resolve({ data: [] }),
    supabase
      .from("favorites")
      .select("entity_id")
      .eq("user_id", ctx.userId)
      .eq("entity_type", "contact")
      .eq("entity_id", id)
      .maybeSingle(),
    getCustomFields(orgId, "contact"),
  ]);
  void recordRecentlyViewed("contact", id, contact.full_name);
  const company = contact.companies as unknown as { id: string; name: string } | null;
  const canEdit = canWrite(ctx, "contacts.update") && canActOnRecord(ctx, "contacts.update", contact.owner_id, true);
  const visible = (f: string) => fieldAccess(ctx, "contact", f) !== "hidden";
  const wa = whatsappLink(contact.whatsapp ?? contact.phone);

  return (
    <>
      <WorkspaceDirectoryFrame
        kind="contacts"
        mode="record"
        breadcrumbs={[{ label: tn("contacts"), href: "/app/contacts" }, { label: contact.full_name }]}
        title={contact.full_name}
        description={[contact.job_title, company?.name].filter(Boolean).join(" · ") || undefined}
        meta={contact.do_not_contact ? <Badge tone="red">{t("doNotContact")}</Badge> : null}
        actions={
          <RecordHeaderActions
            entity="contact"
            id={id}
            editHref={`/app/contacts/${id}/edit`}
            canEdit={canEdit}
            canDelete={canWrite(ctx, "contacts.delete")}
            favorite={Boolean(fav.data)}
          />
        }
      >
        <div className="grid gap-4 xl:grid-cols-[1fr_360px]">
          <div className="space-y-4">
            <Card>
              <CardHeader title={tc("overview")} />
              <CardBody>
                <DescriptionList
                  items={
                    [
                      visible("email") && {
                        label: tc("email"),
                        value: contact.email ? (
                          <a
                            className="inline-flex items-center gap-1 text-primary hover:underline"
                            href={`mailto:${contact.email}`}
                            dir="ltr"
                          >
                            <Mail className="size-3.5" />
                            {contact.email}
                          </a>
                        ) : null,
                      },
                      visible("phone") && {
                        label: tc("phone"),
                        value: contact.phone ? (
                          <a
                            className="inline-flex items-center gap-1 text-primary hover:underline"
                            href={`tel:${contact.phone}`}
                            dir="ltr"
                          >
                            <Phone className="size-3.5" />
                            {contact.phone}
                          </a>
                        ) : null,
                      },
                      {
                        label: tc("whatsapp"),
                        value: wa ? (
                          <a
                            className="inline-flex items-center gap-1 text-success hover:underline"
                            href={wa}
                            target="_blank"
                            rel="noopener noreferrer"
                            dir="ltr"
                          >
                            <MessageCircle className="size-3.5" />
                            {contact.whatsapp ?? contact.phone}
                          </a>
                        ) : null,
                      },
                      {
                        label: tc("company"),
                        value: company ? (
                          <Link href={`/app/companies/${company.id}`} className="text-primary hover:underline">
                            {company.name}
                          </Link>
                        ) : null,
                      },
                      { label: t("department"), value: contact.department },
                      { label: t("preferredChannel"), value: contact.preferred_channel },
                      { label: t("additionalEmails"), value: ((contact.emails as string[]) ?? []).join(", ") || null },
                      { label: t("additionalPhones"), value: ((contact.phones as string[]) ?? []).join(", ") || null },
                      ...customDefs.map((d) => ({
                        label: locale === "ar" && d.label_ar ? d.label_ar : d.label,
                        value: (contact.custom_fields as Record<string, unknown>)?.[d.key] as string | null,
                      })),
                    ].filter(Boolean) as { label: string; value: React.ReactNode }[]
                  }
                />
              </CardBody>
            </Card>
            <ActivitiesPanel
              activities={panels.activities}
              link={{ contact_id: id }}
              timezone={ctx.organization.timezone}
              canCreate={canWrite(ctx, "activities.create")}
              whatsappHref={wa}
            />
            <NotesCard entity="contact" entityId={id} canWrite={ctx.accessLevel === "write"}>
              <Timeline entries={panels.timeline} names={panels.names} timezone={ctx.organization.timezone} />
            </NotesCard>
          </div>
          <aside className="space-y-4">
            <Card>
              <CardHeader title={tc("details")} />
              <CardBody>
                <DescriptionList
                  columns={1}
                  items={[
                    { label: tc("owner"), value: contact.owner_id ? names.get(contact.owner_id) : null },
                    {
                      label: tc("createdAt"),
                      value: formatDateTime(contact.created_at, locale, ctx.organization.timezone),
                    },
                  ]}
                />
              </CardBody>
            </Card>
            {hasModule(ctx, "deals") ? (
              <Card>
                <CardHeader
                  title={t("relatedDeals")}
                  actions={
                    canWrite(ctx, "deals.create") ? (
                      <Link href={`/app/deals/new?contact=${id}`} className="text-xs text-primary hover:underline">
                        + {tc("add")}
                      </Link>
                    ) : undefined
                  }
                />
                <ul className="divide-y divide-border">
                  {(deals.data ?? []).length === 0 ? (
                    <li className="px-5 py-6 text-center text-sm text-muted">—</li>
                  ) : null}
                  {(deals.data ?? []).map(
                    (d: { id: string; name: string; status: string; value: number; currency: string }) => (
                      <li key={d.id} className="flex items-center justify-between gap-2 px-5 py-2.5">
                        <Link href={`/app/deals/${d.id}`} className="truncate text-sm hover:text-primary">
                          {d.name}
                        </Link>
                        <span className="flex shrink-0 items-center gap-2 text-xs">
                          <StatusBadge status={d.status} label={d.status} />
                          <span className="tabular">{formatCurrency(d.value, d.currency, locale)}</span>
                        </span>
                      </li>
                    ),
                  )}
                </ul>
              </Card>
            ) : null}
            {hasModule(ctx, "quotations") ? (
              <Card>
                <CardHeader title={t("relatedQuotations")} />
                <ul className="divide-y divide-border">
                  {(quotes.data ?? []).length === 0 ? (
                    <li className="px-5 py-6 text-center text-sm text-muted">—</li>
                  ) : null}
                  {(quotes.data ?? []).map(
                    (q: { id: string; quote_number: string; title: string; internal_status: string }) => (
                      <li key={q.id} className="flex items-center justify-between gap-2 px-5 py-2.5">
                        <Link href={`/app/quotations/${q.id}`} className="truncate text-sm hover:text-primary">
                          {q.quote_number} · {q.title}
                        </Link>
                        <StatusBadge
                          status={q.internal_status}
                          label={tq(`internal.${q.internal_status}` as "internal.draft")}
                        />
                      </li>
                    ),
                  )}
                </ul>
              </Card>
            ) : null}
            <AttachmentsPanel entity="contact" entityId={id} attachments={panels.attachments} canUpload={canEdit} />
          </aside>
        </div>
      </WorkspaceDirectoryFrame>
    </>
  );
}
