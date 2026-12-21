import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { RecordForm } from "@/components/forms/record-form";
import { Breadcrumb } from "@/components/ui/page-header";
import { OptimusCreateFrame } from "@/components/platform/optimus-create-form";
import { saveLead } from "@/features/leads/actions";
import { leadFormSections } from "@/features/leads/form";
import { requirePermission } from "@/lib/auth/workspace";
import { redactFields } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";

export default async function EditLeadPage({ params }: { params: Promise<{ locale: string; id: string }> }) {
  const { locale, id } = await params;
  const ctx = await requirePermission("leads.update", { write: true });
  const t = await getTranslations("leads");
  const tn = await getTranslations("nav");
  const tc = await getTranslations("common");
  const supabase = await createClient();
  const { data: lead } = await supabase.from("leads").select("*").eq("id", id).is("deleted_at", null).maybeSingle();
  if (!lead) notFound();
  const sections = await leadFormSections(ctx, locale, "edit");

  async function update(values: Record<string, unknown>) {
    "use server";
    return saveLead(values, id);
  }

  return (
    <OptimusCreateFrame
      className="mx-auto max-w-5xl"
      title={t("edit")}
      breadcrumbs={
        <Breadcrumb
          items={[
            { label: tn("leads"), href: "/app/leads" },
            { label: lead.full_name, href: `/app/leads/${id}` },
            { label: tc("edit") },
          ]}
        />
      }
    >
      <RecordForm
        schema="lead"
        sections={sections}
        defaultValues={redactFields(ctx, "lead", lead)}
        action={update}
        submitLabel={tc("saveChanges")}
        redirectTo={`/app/leads/${id}`}
        cancelHref={`/app/leads/${id}`}
      />
    </OptimusCreateFrame>
  );
}
