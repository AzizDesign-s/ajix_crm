import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { RecordForm } from "@/components/forms/record-form";
import { Breadcrumb } from "@/components/ui/page-header";
import { OptimusCreateFrame } from "@/components/platform/optimus-create-form";
import { saveDeal } from "@/features/deals/actions";
import { dealFormSections } from "@/features/deals/form";
import { requirePermission } from "@/lib/auth/workspace";
import { redactFields } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";

export default async function EditDealPage({ params }: { params: Promise<{ locale: string; id: string }> }) {
  const { locale, id } = await params;
  const ctx = await requirePermission("deals.update", { write: true });
  const t = await getTranslations("deals");
  const tn = await getTranslations("nav");
  const tc = await getTranslations("common");
  const supabase = await createClient();
  const { data: deal } = await supabase.from("deals").select("*").eq("id", id).is("deleted_at", null).maybeSingle();
  if (!deal) notFound();
  const sections = await dealFormSections(ctx, locale, "edit");
  async function update(values: Record<string, unknown>) {
    "use server";
    return saveDeal(values, id);
  }
  return (
    <OptimusCreateFrame
      className="mx-auto max-w-5xl"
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
        redirectTo={`/app/deals/${id}`}
        cancelHref={`/app/deals/${id}`}
      />
    </OptimusCreateFrame>
  );
}
