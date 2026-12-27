"use client";
import { useFormatLocale } from "@/components/format-locale";
import { useActionState } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { formatDateTime } from "@/lib/utils";
import { workspaceLeadNoticePlan } from "./workspace-lead-notice-action";
type Result = Awaited<ReturnType<typeof workspaceLeadNoticePlan>>;

export function WorkspaceLeadNotice({
  org,
  id,
  zone,
  initial,
}: {
  org: string;
  id: string;
  zone: string;
  initial: Result;
}) {
  const t = useTranslations("automation.leadNotice");
  const formatLocale = useFormatLocale();
  const [state, submit, pending] = useActionState(async (_: Result, form: FormData) => {
    const choice = form.get("enable");
    if (choice !== "on" && choice !== "off") return workspaceLeadNoticePlan(org, id);
    return workspaceLeadNoticePlan(org, id, choice === "on");
  }, initial);
  return (
    <Card>
      <CardHeader title={t("title")} description={t("note")} />
      <CardBody className="space-y-2">
        <p className="text-sm" role="status">
          {state.status === "enabled"
            ? t("enabled", { date: formatDateTime(state.expires_at, formatLocale, zone) })
            : t(state.status)}
        </p>
        {state.status === "enabled" || state.status === "off" ? (
          <form action={submit} className="flex flex-wrap items-center gap-2">
            {state.status === "off" ? (
              <label className="flex gap-2 text-sm">
                <input type="checkbox" required />
                {t("confirm")}
              </label>
            ) : null}
            <Button
              size="sm"
              variant="outline"
              name="enable"
              value={state.status === "enabled" ? "off" : "on"}
              type="submit"
              loading={pending}
            >
              {t(state.status === "enabled" ? "disable" : "enable")}
            </Button>
          </form>
        ) : null}
      </CardBody>
    </Card>
  );
}
