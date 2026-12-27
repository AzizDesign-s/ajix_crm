"use client";
import { useActionState } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { saveWorkspaceWelcome } from "./workspace-welcome-action";

export function WorkspaceWelcomeControls({
  org,
  user,
  status,
}: {
  org: string;
  user: string;
  status: "pending" | "skipped" | "completed";
}) {
  const t = useTranslations("workspaceEmployeeWelcome");
  const [result, submit, pending] = useActionState(saveWorkspaceWelcome.bind(null, org, user), "");
  return (
    <form action={submit} className="flex flex-wrap items-center gap-2">
      {status === "pending" ? (
        <>
          <Button type="submit" size="sm" name="status" value="skipped" variant="outline" disabled={pending}>
            {t("skip")}
          </Button>
        </>
      ) : (
        <Button type="submit" size="sm" name="status" value="pending" variant="outline" disabled={pending}>
          {t("reopen")}
        </Button>
      )}
      {result === "failed" ? (
        <p role="alert" className="w-full text-sm text-danger">
          {t("failed")}
        </p>
      ) : null}
    </form>
  );
}
