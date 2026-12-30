import { PageHeader } from "@/components/ui/page-header";
import { getTranslations } from "next-intl/server";
import { z } from "zod";
import { Card, CardBody } from "@/components/ui/card";
import { ErrorState } from "@/components/ui/feedback";
import { buttonClass } from "@/components/ui/button";
import { TaskChecklist } from "@/features/activities/task-checklist";
import { Link } from "@/i18n/navigation";
import { requirePermission } from "@/lib/auth/workspace";
import { createClient } from "@/lib/supabase/server";

const response = z.object({
  editable: z.boolean(),
  items: z.array(z.object({ id: z.uuid(), label: z.string(), completed: z.boolean() })).max(50),
});
export async function generateMetadata() {
  const t = await getTranslations("taskChecklist");
  return { title: t("title") };
}

export default async function TaskChecklistPage({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await requirePermission("activities.read");
  const t = await getTranslations("taskChecklist");
  const { id } = await params;
  const safeId = z.uuid().safeParse(id);
  const result = safeId.success
    ? await (
        await createClient()
      ).rpc("read_workspace_task_checklist", { p_org: ctx.organization.id, p_task: safeId.data })
    : null;
  const data = response.safeParse(result?.error ? null : result?.data);
  return (
    <>
      <PageHeader
        title={t("title")}
        description={t("description")}
        actions={
          <Link href="/app/activities?view=tasks" className={buttonClass("outline", "sm")}>
            {t("back")}
          </Link>
        }
      />
      <Card className="max-w-4xl">
        <CardBody>
          {data.success ? (
            <TaskChecklist task={id} items={data.data.items} editable={data.data.editable} />
          ) : (
            <ErrorState title={t("unavailable")} />
          )}
        </CardBody>
      </Card>
    </>
  );
}
