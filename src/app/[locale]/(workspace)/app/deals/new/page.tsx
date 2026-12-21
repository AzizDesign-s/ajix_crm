import { getTranslations } from "next-intl/server";
import { RecordForm } from "@/components/forms/record-form";
import { Breadcrumb } from "@/components/ui/page-header";
import { OptimusCreateFrame } from "@/components/platform/optimus-create-form";
import { getPipelines } from "@/features/crm/lookups";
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
  const t = await getTranslations("deals");
  const tn = await getTranslations("nav");
  const tc = await getTranslations("common");
  const [sections, pipelines] = await Promise.all([
    dealFormSections(ctx, locale, "create"),
    getPipelines(ctx.organization.id),
  ]);
  const pipeline =
    pipelines.find((p) => p.id === first(sp.pipeline)) ?? pipelines.find((p) => p.is_default) ?? pipelines[0];
  const contactId = first(sp.contact);
  let companyId: string | null = null;
  if (contactId) {
    const supabase = await createClient();
    const { data } = await supabase.from("contacts").select("company_id").eq("id", contactId).maybeSingle();
    companyId = data?.company_id ?? null;
  }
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
      <RecordForm
        schema="deal"
        sections={sections}
        defaultValues={{
          currency: ctx.organization.currency,
          owner_id: ctx.userId,
          pipeline_id: pipeline?.id ?? "",
          stage_id: pipeline?.stages.find((s) => s.kind === "open")?.id ?? "",
          contact_id: contactId ?? "",
          company_id: companyId ?? "",
        }}
        action={create}
        submitLabel={tc("create")}
        redirectTo="/app/deals/:id"
        cancelHref="/app/deals"
      />
    </OptimusCreateFrame>
  );
}
