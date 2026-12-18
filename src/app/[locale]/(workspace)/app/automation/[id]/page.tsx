import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/ui/page-header";
import { createClient } from "@/lib/supabase/server";
import { AutomationEditor } from "../editor";

export default async function EditAutomationPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const t = await getTranslations("automation");
  const supabase = await createClient();
  const { data } = await supabase
    .from("automation_workflows")
    .select("id, name, description, trigger_event, conditions, actions, is_active, max_runs_per_hour")
    .eq("id", id)
    .maybeSingle();
  if (!data) notFound();
  return (
    <>
      <PageHeader
        title={data.name}
        breadcrumbs={[{ label: t("title"), href: "/app/automation" }, { label: data.name }]}
      />
      <AutomationEditor id={data.id} initial={{ ...data, description: data.description ?? "" }} />
    </>
  );
}
