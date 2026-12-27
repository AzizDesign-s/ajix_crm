"use client";

import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useId, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { Link } from "@/i18n/navigation";
import type { RecordColumnLayout } from "./record-column-visibility-model";
import { changeWorkspaceRoleTableDefault } from "./workspace-table-default-action";
import type { WorkspaceTableDefaults } from "./workspace-table-default-controls";

export function WorkspaceRoleDefaultControls({
  scope,
  layout,
  defaults,
}: {
  scope: string;
  layout: RecordColumnLayout;
  defaults: WorkspaceTableDefaults;
}) {
  const t = useTranslations("leadRoleTableDefault");
  const router = useRouter(),
    id = useId();
  const [role, setRole] = useState("");
  const [review, setReview] = useState<"save" | "clear">();
  const [feedback, setFeedback] = useState<"saved" | "failed">();
  const [pending, start] = useTransition();
  if (!defaults.canManageRole) return null;
  const choices = defaults.roleChoices ?? [];
  const selected = choices.find((item) => item.id === role);
  function confirm() {
    if (!review || !selected) return;
    const { order, hidden, density } = layout;
    setFeedback(undefined);
    start(async () => {
      try {
        const result = await changeWorkspaceRoleTableDefault(
          defaults.entity,
          scope,
          selected.id,
          review,
          review === "save" ? { order, hidden, density } : undefined,
        );
        if (!result.ok) throw Error();
        setReview(undefined);
        setFeedback("saved");
        router.refresh();
      } catch {
        setFeedback("failed");
      }
    });
  }
  return (
    <section className="mt-3 max-w-64 space-y-2 border-t border-border pt-2">
      <h3 className="text-sm font-semibold">{t("title")}</h3>
      <p className="text-xs text-muted">
        {t(defaults.entity === "leads" ? "description" : (`${defaults.entity}Description` as const))}
      </p>
      {!defaults.roleAvailable ? (
        <p className="text-xs text-muted">{t("unavailable")}</p>
      ) : !defaults.verified ? (
        <Link
          className="text-sm text-primary underline"
          href={"/mfa?next=" + encodeURIComponent("/app/" + defaults.entity)}
        >
          {t("verify")}
        </Link>
      ) : !choices.length ? (
        <p className="text-xs text-muted">
          {t(defaults.entity === "leads" ? "none" : (`${defaults.entity}None` as const))}
        </p>
      ) : (
        <>
          <label htmlFor={id} className="text-xs font-medium">
            {t("role")}
          </label>
          <Select
            id={id}
            value={role}
            onChange={(e) => {
              setRole(e.target.value);
              setReview(undefined);
              setFeedback(undefined);
            }}
            disabled={pending}
            placeholder={t("choose")}
            options={choices.map((item) => ({ value: item.id, label: item.name }))}
          />
          {review && selected ? (
            <>
              <p className="text-xs">
                {t(review === "save" ? "confirmSave" : "confirmClear", { name: selected.name })}
              </p>
              <div className="flex flex-wrap gap-1">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={pending}
                  onClick={() => setReview(undefined)}
                >
                  {t("cancel")}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant={review === "clear" ? "danger-outline" : "primary"}
                  loading={pending}
                  onClick={confirm}
                >
                  {t("confirm")}
                </Button>
              </div>
            </>
          ) : (
            <div className="flex flex-wrap gap-1">
              <Button type="button" size="sm" variant="outline" disabled={!selected} onClick={() => setReview("save")}>
                {t("save")}
              </Button>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                disabled={!selected?.hasDefault}
                onClick={() => setReview("clear")}
              >
                {t("clear")}
              </Button>
            </div>
          )}
        </>
      )}
      {feedback ? (
        <p role={feedback === "failed" ? "alert" : "status"} className="text-xs">
          {t(feedback)}
        </p>
      ) : null}
    </section>
  );
}
