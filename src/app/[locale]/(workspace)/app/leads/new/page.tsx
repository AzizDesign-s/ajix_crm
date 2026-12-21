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

export default async function NewLeadPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const ctx = await requirePermission("leads.create", { write: true });
  const t = await getTranslations("leads");
  const tn = await getTranslations("nav");
  const tc = await getTranslations("common");
  const sections = await leadFormSections(ctx, locale, "create");
  const defaultStatus = (await getLeadStatuses(ctx.organization.id)).find((s) => s.is_default)?.id ?? "";

  async function create(values: Record<string, unknown>) {
    "use server";
    return saveLead(values);
  }

  return (
    <OptimusCreateFrame
      className="mx-auto max-w-5xl"
      title={t("new")}
      breadcrumbs={<Breadcrumb items={[{ label: tn("leads"), href: "/app/leads" }, { label: t("new") }]} />}
    >
      <RecordForm
        schema="lead"
        sections={sections}
        defaultValues={{
          priority: "medium",
          currency: ctx.organization.currency,
          status_id: defaultStatus,
          owner_id: ctx.userId,
        }}
        action={create}
        submitLabel={tc("create")}
        redirectTo="/app/leads/:id"
        cancelHref="/app/leads"
      />
    </OptimusCreateFrame>
  );
}
