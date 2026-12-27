"use client";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/overlay";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { useAction } from "@/hooks/use-action";
import { applyLeadScore, saveLeadScoreRules } from "./lead-score-action";
import type { ScoreRules, ScoreSnapshot } from "./lead-score-model";
const keys = ["qualified", "priority", "follow_up"] as const;
export function LeadScoreRulesForm({ org, rules, canManage }: { org: string; rules: ScoreRules; canManage: boolean }) {
  const t = useTranslations("leadScore");
  const [weights, setWeights] = useState({
    qualified: rules.qualified,
    priority: rules.priority,
    follow_up: rules.follow_up,
  });
  const { run, pending } = useAction();
  const total = keys.reduce((sum, key) => sum + weights[key], 0);
  const valid =
    keys.every((key) => Number.isInteger(weights[key]) && weights[key] >= 0 && weights[key] <= 100) && total <= 100;
  return (
    <form
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (valid && canManage) void run(() => saveLeadScoreRules(org, { ...weights, revision: rules.revision }));
      }}
    >
      <div className="grid gap-3 sm:grid-cols-3">
        {keys.map((key) => (
          <FormField key={key} label={t(key)}>
            <Input
              type="number"
              min={0}
              max={100}
              step={1}
              value={weights[key]}
              disabled={!canManage || pending}
              onChange={(e) => setWeights((prev) => ({ ...prev, [key]: e.target.valueAsNumber || 0 }))}
            />
          </FormField>
        ))}
      </div>
      <p className={valid ? "text-sm text-muted" : "text-sm text-danger"}>{t("total", { total })}</p>
      {canManage && (
        <Button type="submit" disabled={!valid || pending}>
          {t("saveRules")}
        </Button>
      )}
    </form>
  );
}
export function LeadScoreApply({ org, id, snapshot }: { org: string; id: string; snapshot: ScoreSnapshot }) {
  const t = useTranslations("leadScore"),
    common = useTranslations("common"),
    { run } = useAction();
  return (
    <ConfirmDialog
      title={t("confirmTitle")}
      body={t("confirmBody", { score: snapshot.suggested })}
      confirmLabel={t("apply")}
      cancelLabel={common("cancel")}
      trigger={
        <Button size="sm" variant="outline">
          {t("apply")}
        </Button>
      }
      onConfirm={async () => Boolean(await run(() => applyLeadScore(org, id, snapshot)))}
    />
  );
}
