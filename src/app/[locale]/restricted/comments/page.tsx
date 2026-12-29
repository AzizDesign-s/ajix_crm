import { getTranslations } from "next-intl/server";
import { z } from "zod";
import { PublicFrame } from "@/components/layouts/public-frame";
import { buttonClass } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ErrorState } from "@/components/ui/feedback";
import { PageHeader } from "@/components/ui/page-header";
import { privateTaskCommentRows } from "@/features/restricted/private-task-comment-model";
import { LitePrivateTaskComments } from "@/features/restricted/private-task-comments";
import { Link } from "@/i18n/navigation";
import { first, type SearchParams } from "@/lib/list-params";
import { createClient } from "@/lib/supabase/server";

export default async function RestrictedTaskComments({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const t = await getTranslations("litePrivateComments");
  const query = await searchParams;
  const workspace = z.uuid().safeParse(first(query.workspace));
  const task = z.uuid().safeParse(first(query.task));
  const db = await createClient();
  const { data: session } = await db.auth.getClaims();
  const result =
    workspace.success && task.success && session?.claims.aal === "aal2"
      ? await db.rpc("workspace_lite_private_task_comments", {
          p_org: workspace.data,
          p_task: task.data,
          p_operation: "list",
        })
      : null;
  const comments = privateTaskCommentRows.safeParse(result?.error ? null : result?.data);
  return (
    <PublicFrame width="narrow">
      <PageHeader
        title={t("title")}
        actions={
          <Link
            href={workspace.success ? `/restricted?workspace=${workspace.data}` : "/restricted"}
            className={buttonClass("outline", "sm")}
          >
            {t("back")}
          </Link>
        }
      />
      {workspace.success && task.success && comments.success ? (
        <LitePrivateTaskComments workspace={workspace.data} task={task.data} data={comments.data} />
      ) : (
        <Card>
          <ErrorState title={t("unavailable")} />
        </Card>
      )}
    </PublicFrame>
  );
}
