import { RecordPager } from "@/components/shared/record-pager";
import { recordColumnScope } from "@/components/data-table/record-column-visibility-model";
import { linkedComposeHref } from "@/features/communication/linked-compose-model";
import { ContactArchiveDetail, loadContactArchiveState } from "@/features/contacts/contact-archive-view";
import { secondaryMethodAccess, secondaryMethodText } from "@/features/contacts/secondary-methods";
import { RelatedWorkspaceRecords } from "@/features/crm/related-workspace-records";
import { WorkspaceSafeDirectory } from "@/features/crm/workspace-safe-directory";
import { needsSafeDirectory } from "@/features/crm/workspace-safe-directory-model";
import { WorkspaceRecordImage } from "@/features/records/workspace-record-image";
import { WorkspaceDirectoryFrame } from "@/features/crm/workspace-directory-frame";
import { Mail, MessageCircle, Phone } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { RecordHeaderActions } from "@/components/shared/record-header-actions";
import { ActivitiesPanel, AttachmentsPanel, NotesCard, Timeline } from "@/components/shared/record-panels";
import { Badge } from "@/components/ui/badge";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { DescriptionList } from "@/components/ui/page-header";
import { arrangeDetails } from "@/features/customization/record-layout-model";
import { loadRecordLayout } from "@/features/customization/record-layout-read";
import { memberNameMap } from "@/features/crm/lookups";
import { loadRecordPanels } from "@/features/records/queries";
import { recordRecentlyViewed } from "@/features/shell/actions";
import { Link } from "@/i18n/navigation";
import { requirePermission } from "@/lib/auth/workspace";
import { canActOnRecord, canWrite, fieldAccess } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { RecordSectionLinks } from "@/components/shared/record-section-links";
import { linkedDealItems, RecordSummary } from "@/features/records/record-summary";
import { recordMetaItems } from "@/features/records/record-meta";
import { whatsappLink } from "@/lib/utils";

export async function generateMetadata() {
  const t = await getTranslations("nav");
  return { title: t("contacts") };
}

export default async function ContactDetailPage({ params }: { params: Promise<{ locale: string; id: string }> }) {
  const { locale, id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const ctx = await requirePermission("contacts.read");
  const archiveState = await loadContactArchiveState(ctx, id);
  if (needsSafeDirectory(ctx))
    return (
      <WorkspaceSafeDirectory
        ctx={ctx}
        entity="contacts"
        id={id}
        contactArchive={archiveState}
        related={
          <>
            <WorkspaceRecordImage ctx={ctx} kind="contact" id={id} />
            <RelatedWorkspaceRecords
              ctx={ctx}
              parent="contacts"
              id={id}
              locale={locale}
              contactArchived={Boolean(archiveState?.archived_at)}
            />
          </>
        }
      />
    );
  const t = await getTranslations("contacts");
  const tc = await getTranslations("common");
  const companyArchive = await getTranslations("companyArchive");
  const tn = await getTranslations("nav");
  const supabase = await createClient();
  const { data: contact } = await supabase
    .from("contacts")
    .select(
      "id,full_name,job_title,owner_id,department,archived_at,do_not_contact,email,emails,phone,phones,whatsapp,preferred_channel,created_at,updated_at,created_by,updated_by,companies(id,name,archived_at)",
    )
    .eq("id", id)
    .eq("organization_id", ctx.organization.id)
    .is("deleted_at", null)
    .maybeSingle();
  if (!contact) notFound();
  const orgId = ctx.organization.id;
  const [names, panels, fav] = await Promise.all([
    memberNameMap(orgId),
    loadRecordPanels(ctx, "contacts", "contact_id", id),
    supabase.rpc("workspace_record_bookmarks", {
      p_org: ctx.organization.id,
      p_operation: "status",
      p_kind: "contact",
      p_id: id,
    }),
  ]);
  void recordRecentlyViewed("contact", id);
  const company = contact.companies as unknown as { id: string; name: string; archived_at: string | null } | null;
  const archived = contact.archived_at !== null;
  const canEdit =
    !archived && canWrite(ctx, "contacts.update") && canActOnRecord(ctx, "contacts.update", contact.owner_id, true);
  const visible = (f: string) => fieldAccess(ctx, "contact", f) !== "hidden";
  const whatsappNumber = visible("whatsapp") ? (contact.whatsapp ?? (visible("phone") ? contact.phone : null)) : null;
  const wa = archived || contact.do_not_contact ? null : whatsappLink(whatsappNumber);

  return (
    <>
      <WorkspaceDirectoryFrame
        mode="record"
        breadcrumbs={[{ label: tn("contacts"), href: "/app/contacts" }, { label: contact.full_name }]}
        title={contact.full_name}
        description={[contact.job_title, company?.name].filter(Boolean).join(" · ") || undefined}
        meta={contact.do_not_contact ? <Badge tone="red">{t("doNotContact")}</Badge> : null}
        actions={
          <>
            <ContactArchiveDetail ctx={ctx} id={id} state={archiveState} />
            <RecordPager
              table="contacts"
              id={id}
              scope={recordColumnScope("contacts", ctx.organization.id, ctx.userId)}
              canDuplicate={canWrite(ctx, "contacts.create")}
            />
            <RecordHeaderActions
              entity="contact"
              id={id}
              editHref={`/app/contacts/${id}/edit`}
              canEdit={canEdit}
              canDelete={!archived && canWrite(ctx, "contacts.delete")}
              favorite={Boolean(fav.data)}
            />
          </>
        }
      >
        <RecordSummary
          table="contacts"
          id={id}
          name={contact.full_name}
          owner={visible("owner_id") ? (contact.owner_id ? (names.get(contact.owner_id) ?? "—") : null) : undefined}
          canEdit={canEdit}
          items={await linkedDealItems(ctx, "contact_id", id, locale)}
        />
        <RecordSectionLinks show={["overview", "activities", "timeline", "details", "attachments"]} />
        <div className="grid min-w-0 grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1fr)_360px]">
          <div className="min-w-0 space-y-4">
            <Card id="record-overview" className="scroll-mt-20">
              <CardHeader title={tc("overview")} />
              <CardBody>
                <DescriptionList
                  items={arrangeDetails(
                    [
                      visible("email") && {
                        field: "email",
                        label: tc("email"),
                        value:
                          contact.email && (archived || contact.do_not_contact) ? (
                            contact.email
                          ) : contact.email ? (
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
                        field: "phone",
                        label: tc("phone"),
                        value:
                          contact.phone && (archived || contact.do_not_contact) ? (
                            contact.phone
                          ) : contact.phone ? (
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
                        field: "whatsapp",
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
                            {whatsappNumber}
                          </a>
                        ) : null,
                      },
                      {
                        field: "company_id",
                        label: tc("company"),
                        value: company ? (
                          <Link href={`/app/companies/${company.id}`} className="text-primary hover:underline">
                            {company.name}
                            {company.archived_at ? (
                              <span className="ms-1 text-xs text-muted">({companyArchive("archived")})</span>
                            ) : null}
                          </Link>
                        ) : null,
                      },
                      { field: "department", label: t("department"), value: contact.department },
                      {
                        field: "preferred_channel",
                        label: t("preferredChannel"),
                        value: contact.preferred_channel ? tc(contact.preferred_channel) : null,
                      },
                      secondaryMethodAccess(ctx, "email") !== "hidden" && {
                        field: "extra_emails",
                        label: t("additionalEmails"),
                        value: secondaryMethodText(contact.emails) || null,
                      },
                      secondaryMethodAccess(ctx, "phone") !== "hidden" && {
                        field: "extra_phones",
                        label: t("additionalPhones"),
                        value: secondaryMethodText(contact.phones) || null,
                      },
                    ].filter(Boolean) as { field?: string; label: string; value: React.ReactNode }[],
                    await loadRecordLayout(ctx.organization.id, "contact"),
                  )}
                />
              </CardBody>
            </Card>
            <ActivitiesPanel
              activities={panels.activities}
              link={{ contact_id: id }}
              timezone={ctx.organization.timezone}
              canCreate={!archived && canWrite(ctx, "activities.create")}
              allowStatusChanges={!archived}
              whatsappHref={wa}
              composeEmailHref={linkedComposeHref(
                ctx,
                "contact",
                id,
                !archived,
                Boolean(contact.email) && !contact.do_not_contact,
              )}
            />
            <NotesCard
              workspaceId={ctx.organization.id}
              timezone={ctx.organization.timezone}
              names={panels.names}
              notes={panels.notes}
              entity="contact"
              entityId={id}
              canWrite={!archived && ctx.accessLevel === "write"}
            >
              <Timeline entries={panels.timeline} names={panels.names} timezone={ctx.organization.timezone} />
            </NotesCard>
          </div>
          <aside className="min-w-0 space-y-4">
            <Card id="record-details" className="scroll-mt-20">
              <CardHeader title={tc("details")} />
              <CardBody>
                <DescriptionList
                  columns={1}
                  items={[
                    {
                      label: tc("owner"),
                      value: visible("owner_id") && contact.owner_id ? names.get(contact.owner_id) : null,
                    },
                    ...recordMetaItems(contact, {
                      visible,
                      names,
                      label: tc,
                      locale,
                      timezone: ctx.organization.timezone,
                    }),
                  ]}
                />
              </CardBody>
            </Card>
            <WorkspaceRecordImage ctx={ctx} kind="contact" id={id} />
            <RelatedWorkspaceRecords ctx={ctx} parent="contacts" id={id} locale={locale} contactArchived={archived} />
            <AttachmentsPanel
              workspaceId={ctx.organization.id}
              entity="contact"
              entityId={id}
              attachments={panels.attachments}
              canUpload={canEdit}
            />
          </aside>
        </div>
      </WorkspaceDirectoryFrame>
    </>
  );
}
