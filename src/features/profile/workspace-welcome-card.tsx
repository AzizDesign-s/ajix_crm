import { getTranslations } from "next-intl/server";
import { z } from "zod";
import { Bookmark } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { getWorkspace } from "@/lib/auth/workspace";
import type { WorkspaceContext } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { WorkspaceWelcomeTour } from "./workspace-welcome-tour";
import { workspaceWelcomeSteps } from "./workspace-welcome-tour-model";
import { WorkspaceWelcomeControls } from "./workspace-welcome-controls";

const state = z.object({
  license: z.enum(["full", "lite", "billing"]),
  status: z.enum(["pending", "skipped", "completed"]).nullable(),
});
export async function WorkspaceWelcomeCard({
  mode = "profile",
  workspace,
}: { mode?: "profile" | "dashboard"; workspace?: WorkspaceContext } = {}) {
  const ctx = workspace ?? (await getWorkspace());
  const t = await getTranslations("workspaceEmployeeWelcome");
  const db = await createClient();
  const read = await db.rpc("read_workspace_employee_welcome", { p_org: ctx.organization.id });
  const data = state.safeParse(read.error ? null : read.data);
  const status = data.success && data.data.license === "full" ? data.data.status : null;
  const steps = workspaceWelcomeSteps(ctx);
  if (mode === "dashboard") {
    if (status !== "pending" || !steps.length) return null;
    return (
      <Card className="my-4 flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
        <div className="min-w-0 flex-1 basis-64">
          <h2 className="text-sm font-semibold">{t("tourDashboard")}</h2>
          <p className="text-13 text-muted">{t("tourDashboardHint")}</p>
        </div>
        <WorkspaceWelcomeTour
          key={ctx.organization.id + ctx.userId}
          org={ctx.organization.id}
          user={ctx.userId}
          steps={steps}
        />
      </Card>
    );
  }
  return (
    <Card className="mt-5">
      <CardHeader
        title={
          <span className="flex items-center gap-2">
            <Bookmark aria-hidden className="size-4" />
            {t("title")}
          </span>
        }
        description={t("description")}
      />
      <CardBody className="space-y-4">
        {!data.success ? (
          <p role="status" className="text-sm text-muted">
            {t("unavailable")}
          </p>
        ) : !status ? (
          <p className="text-sm text-muted">{t("unsupported")}</p>
        ) : (
          <>
            <div className="flex flex-wrap gap-2">
              <Badge>{t("role", { name: ctx.role.name })}</Badge>
              <Badge>{t("full")}</Badge>
              <Badge>{t(status)}</Badge>
            </div>
            {status === "pending" && steps.length ? (
              <WorkspaceWelcomeTour
                key={ctx.organization.id + ctx.userId}
                org={ctx.organization.id}
                user={ctx.userId}
                steps={steps}
              />
            ) : null}
            <WorkspaceWelcomeControls
              key={ctx.organization.id}
              org={ctx.organization.id}
              user={ctx.userId}
              status={status}
            />
          </>
        )}
      </CardBody>
    </Card>
  );
}
