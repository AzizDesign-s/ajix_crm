import { loadRecordCopy, recordCopyDefaults } from "@/features/records/record-copy";
import { Alert } from "@/components/ui/feedback";
import { first, type SearchParams } from "@/lib/list-params";
import { WorkspaceSafeCreate } from "@/features/crm/workspace-safe-create";
import { needsSafeDirectory } from "@/features/crm/workspace-safe-directory-model";
import { getTranslations } from "next-intl/server";
import { RecordForm } from "@/components/forms/record-form";
import { Breadcrumb } from "@/components/ui/page-header";
import { OptimusCreateFrame } from "@/components/platform/optimus-create-form";
import { getLeadStatuses } from "@/features/crm/lookups";
import { saveLead } from "@/features/leads/actions";
import { leadFormSections } from "@/features/leads/form";
import { requirePermission } from "@/lib/auth/workspace";

export async function generateMetadata() {
  const t = await getTranslations("leads");
  return { title: t("new") };
}

export default async function NewLeadPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<SearchParams>;
}) {
  const { locale } = await params;
  const copyId = first((await searchParams).copy);
  const ctx = await requirePermission("leads.create", { write: true });
  if (needsSafeDirectory(ctx)) return <WorkspaceSafeCreate ctx={ctx} entity="leads" locale={locale} />;
  const t = await getTranslations("leads");
  const tn = await getTranslations("nav");
  const tc = await getTranslations("common");
  const sections = await leadFormSections(ctx, locale, "create");
  const defaultStatus = (await getLeadStatuses(ctx.organization.id)).find((s) => s.is_default)?.id ?? "";

  const copy = await loadRecordCopy(ctx, "leads", copyId);
  async function create(values: Record<string, unknown>) {
    "use server";
    return saveLead(values);
  }

  return (
    <OptimusCreateFrame
      buddy
      title={t("new")}
      breadcrumbs={<Breadcrumb items={[{ label: tn("leads"), href: "/app/leads" }, { label: t("new") }]} />}
    >
      {copy.state === "missing" ? (
        <Alert tone="warning">{(await getTranslations("recordPager"))("copyMissing")}</Alert>
      ) : null}
      {copy.state === "ready" ? <Alert>{(await getTranslations("recordPager"))("copyNote")}</Alert> : null}
      <RecordForm
        schema="lead"
        sections={
          // Copied details must be seen, so a copy starts with every field open.
          copy.state === "ready"
            ? sections.map((part) => ({ ...part, fields: part.fields.map((field) => ({ ...field, more: false })) }))
            : sections
        }
        defaultValues={{
          priority: "medium",
          currency: ctx.organization.currency,
          status_id: defaultStatus,
          owner_id: ctx.userId,
          ...recordCopyDefaults(sections, copy.values),
        }}
        action={create}
        submitLabel={tc("create")}
        allowCreateAnother
        matches
        draftKey={copy.state === "ready" ? undefined : `${ctx.organization.id}:${ctx.userId}:leads`}
        redirectTo="/app/leads/:id"
        cancelHref="/app/leads"
      />
    </OptimusCreateFrame>
  );
}
