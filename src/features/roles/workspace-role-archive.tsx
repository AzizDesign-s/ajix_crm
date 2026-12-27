"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/overlay";
import { archiveWorkspaceRole } from "./workspace-role-archive-action";

export function WorkspaceRoleArchive({ id, archived, expected }: { id: string; archived: boolean; expected: string }) {
  const t = useTranslations("workspaceRoleArchive"),
    tc = useTranslations("common");
  const [result, setResult] = useState<"saved" | "invalid" | "stale" | "in_use" | "unavailable">();
  const router = useRouter();
  const operation = archived ? "restore" : "archive";
  return (
    <div className="space-y-1">
      <ConfirmDialog
        title={t(operation)}
        body={t(archived ? "restoreConfirm" : "archiveConfirm")}
        confirmLabel={t(operation)}
        cancelLabel={tc("cancel")}
        destructive={!archived}
        trigger={
          <Button type="button" variant={archived ? "outline" : "danger-outline"}>
            {t(operation)}
          </Button>
        }
        onConfirm={async () => {
          const outcome = await archiveWorkspaceRole({ id, operation, expected });
          setResult(outcome.status);
          if (outcome.status === "saved") {
            router.refresh();
            return true;
          }
          return false;
        }}
      />
      {result && result !== "saved" ? (
        <p role="status" className="text-xs text-danger">
          {t(result)}
        </p>
      ) : null}
    </div>
  );
}
