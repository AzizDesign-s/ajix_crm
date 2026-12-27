"use client";

import { useTranslations } from "next-intl";
import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { saveWorkspaceInboxFilter } from "./workspace-inbox-filter-action";

export function WorkspaceInboxFilter({ org, hidden }: { org: string; hidden: string[] }) {
  const t = useTranslations("workspaceNotifications");
  const common = useTranslations("common");
  const [status, submit, pending] = useActionState(saveWorkspaceInboxFilter.bind(null, org), "");
  return (
    <Card>
      <CardHeader title={t("preferenceTitle")} description={t("preferenceNote")} />
      <CardBody>
        <form action={submit} className="flex flex-wrap items-center gap-4">
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" name="lead.captured" defaultChecked={hidden.includes("lead.captured")} />
            {t("hideCaptured")}
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" name="task.overdue" defaultChecked={hidden.includes("task.overdue")} />
            {t("hideOverdue")}
          </label>
          <Button type="submit" size="sm" disabled={pending}>
            {common("save")}
          </Button>
          {status === "preferenceError" || status === "preferenceSaved" ? (
            <p role="status" className="text-sm">
              {t(status)}
            </p>
          ) : null}
        </form>
      </CardBody>
    </Card>
  );
}
