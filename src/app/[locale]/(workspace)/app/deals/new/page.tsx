import { loadRecordCopy, recordCopyDefaults } from "@/features/records/record-copy";
import { Alert } from "@/components/ui/feedback";
import { WorkspaceSafeCreate } from "@/features/crm/workspace-safe-create";
import { needsSafeDirectory } from "@/features/crm/workspace-safe-directory-model";
import { getTranslations } from "next-intl/server";
import { RecordForm } from "@/components/forms/record-form";
import { Breadcrumb } from "@/components/ui/page-header";
import { OptimusCreateFrame } from "@/components/platform/optimus-create-form";
import { readBranchPipelines, startingPipeline } from "@/features/branches/branch-pipelines";
import { getPipelines } from "@/features/crm/lookups";
import { closedStages } from "@/features/deals/stage-access-read";
import { saveDeal } from "@/features/deals/actions";
import { dealFormSections } from "@/features/deals/form";
import { requirePermission } from "@/lib/auth/workspace";
import { first, type SearchParams } from "@/lib/list-params";
import { createClient } from "@/lib/supabase/server";

export default async function NewDealPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<SearchParams>;
}) {
  const { locale } = await params;
  const sp = await searchParams;
  const ctx = await requirePermission("deals.create", { write: true });
  if (needsSafeDirectory(ctx))
    return (
      <>
        {first(sp.contact) ? (
          <Alert tone="warning">{(await getTranslations("contactArchive"))("unavailablePrefill")}</Alert>
        ) : null}
        <WorkspaceSafeCreate ctx={ctx} entity="deals" locale={locale} />
      </>
    );
  const t = await getTranslations("deals");
  const tn = await getTranslations("nav");
  const tc = await getTranslations("common");
  const copy = await loadRecordCopy(ctx, "deals", first(sp.copy));
  const [pipelines, closed] = await Promise.all([getPipelines(ctx.organization.id), closedStages(ctx.organization.id)]);
  const branch = await readBranchPipelines(ctx.organization.id);
  const pipeline = startingPipeline(pipelines, first(sp.pipeline), branch?.mine);
  const requestedContactId = first(sp.contact) ?? (copy.values.contact_id as string | null | undefined);
  let contactId: string | null = requestedContactId ?? null;
  let companyId: string | null = null;
  if (contactId) {
    const supabase = await createClient();
    const { data } = await supabase
      .from("contacts")
      .select("company_id")
      .eq("organization_id", ctx.organization.id)
      .eq("id", contactId)
      .is("deleted_at", null)
      .is("archived_at", null)
      .maybeSingle();
    if (!data) contactId = null;
    companyId = data?.company_id ?? null;
  }
  companyId = (copy.values.company_id as string | null | undefined) ?? companyId;
  // A copy starts as an open deal, whatever happened to the original.
  const copiedStage = pipelines
    .find((p) => p.id === copy.values.pipeline_id)
    ?.stages.find((s) => s.id === copy.values.stage_id);
  if (copiedStage?.kind !== "open" || closed.includes(copiedStage.id)) {
    delete copy.values.pipeline_id;
    delete copy.values.stage_id;
    delete copy.values.probability;
  }
  const requestedCompanyId = companyId;
  const sections = await dealFormSections(ctx, locale, "create", contactId, companyId);
  const fields = sections.flatMap((s) => s.fields);
  if (!fields.find((f) => f.name === "contact_id")?.options?.some((o) => o.value === contactId)) contactId = null;
  if (!fields.find((f) => f.name === "company_id")?.options?.some((o) => o.value === companyId)) companyId = null;
  async function create(values: Record<string, unknown>) {
    "use server";
    return saveDeal(values);
  }
  return (
    <OptimusCreateFrame
      className="mx-auto max-w-5xl"
      title={t("new")}
      breadcrumbs={<Breadcrumb items={[{ label: tn("deals"), href: "/app/deals" }, { label: t("new") }]} />}
    >
      {requestedContactId && !contactId ? (
        <Alert tone="warning">{(await getTranslations("contactArchive"))("unavailablePrefill")}</Alert>
      ) : null}
      {requestedCompanyId && !companyId ? (
        <Alert tone="warning">{(await getTranslations("companyArchive"))("unavailablePrefill")}</Alert>
      ) : null}
      {copy.state === "missing" ? (
        <Alert tone="warning">{(await getTranslations("recordPager"))("copyMissing")}</Alert>
      ) : null}
      {copy.state === "ready" ? <Alert>{(await getTranslations("recordPager"))("copyNote")}</Alert> : null}
      <RecordForm
        schema="deal"
        sections={sections}
        defaultValues={{
          currency: ctx.organization.currency,
          owner_id: ctx.userId,
          pipeline_id: pipeline?.id ?? "",
          stage_id: pipeline?.stages.find((s) => s.kind === "open" && !closed.includes(s.id))?.id ?? "",
          contact_id: contactId ?? "",
          company_id: companyId ?? "",
          ...recordCopyDefaults(sections, copy.values),
        }}
        action={create}
        submitLabel={tc("create")}
        allowCreateAnother
        draftKey={copy.state === "ready" ? undefined : `${ctx.organization.id}:${ctx.userId}:deals`}
        redirectTo="/app/deals/:id"
        cancelHref="/app/deals"
      />
    </OptimusCreateFrame>
  );
}
