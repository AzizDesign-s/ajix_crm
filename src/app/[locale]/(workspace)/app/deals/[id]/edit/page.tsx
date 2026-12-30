import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { RecordForm } from "@/components/forms/record-form";
import { Breadcrumb } from "@/components/ui/page-header";
import { OptimusCreateFrame } from "@/components/platform/optimus-create-form";
import { workspaceEditRevision } from "@/features/records/workspace-record-revision";
import { saveDeal } from "@/features/deals/actions";
import { dealFormSections } from "@/features/deals/form";
import { requirePermission } from "@/lib/auth/workspace";
import { fieldAccess, redactFields } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";

export async function generateMetadata() {
  const t = await getTranslations("deals");
  return { title: t("edit") };
}

export default async function EditDealPage({ params }: { params: Promise<{ locale: string; id: string }> }) {
  const { locale, id } = await params;
  const ctx = await requirePermission("deals.update", { write: true });
  const t = await getTranslations("deals");
  const tn = await getTranslations("nav");
  const tc = await getTranslations("common");
  const supabase = await createClient();
  const { data: deal } = await supabase
    .from("deals")
    .select("*")
    .eq("id", id)
    .eq("organization_id", ctx.organization.id)
    .is("deleted_at", null)
    .maybeSingle();
  if (!deal) notFound();
  const loadedRevision = workspaceEditRevision.safeParse(deal.updated_at);
  if (!loadedRevision.success) notFound();
  const expectedUpdatedAt = loadedRevision.data;
  const sections = await dealFormSections(
    ctx,
    locale,
    "edit",
    fieldAccess(ctx, "deal", "contact_id") === "hidden" ? null : deal.contact_id,
    fieldAccess(ctx, "deal", "company_id") === "hidden" ? null : deal.company_id,
  );
  async function update(values: Record<string, unknown>) {
    "use server";
    return saveDeal(values, id, expectedUpdatedAt);
  }
  return (
    <OptimusCreateFrame
      buddy
      title={t("edit")}
      breadcrumbs={
        <Breadcrumb
          items={[
            { label: tn("deals"), href: "/app/deals" },
            { label: deal.name, href: `/app/deals/${id}` },
            { label: tc("edit") },
          ]}
        />
      }
    >
      <RecordForm
        schema="deal"
        sections={sections}
        defaultValues={redactFields(ctx, "deal", deal)}
        action={update}
        submitLabel={tc("saveChanges")}
        allowContinue
        redirectTo={`/app/deals/${id}`}
        cancelHref={`/app/deals/${id}`}
      />
    </OptimusCreateFrame>
  );
}
