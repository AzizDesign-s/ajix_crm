import { getTranslations } from "next-intl/server";
import { Alert } from "@/components/ui/feedback";
import type { WorkspaceContext } from "@/lib/permissions";
import { WorkspaceSafeDirectory } from "./workspace-safe-directory";

export async function WorkspaceBoardFallback({
  ctx,
  entity,
  page,
}: {
  ctx: WorkspaceContext;
  entity: "leads" | "deals";
  page?: unknown;
}) {
  const t = await getTranslations("workspaceKanban");
  return (
    <div className="space-y-3">
      <Alert tone="info" title={t("restrictedTitle")}>
        {t("restrictedBody")}
      </Alert>
      <WorkspaceSafeDirectory ctx={ctx} entity={entity} page={page} />
    </div>
  );
}
