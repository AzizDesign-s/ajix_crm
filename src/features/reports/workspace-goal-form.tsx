"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { ConfirmDialog } from "@/components/ui/overlay";
import { Select } from "@/components/ui/select";
import { useAction } from "@/hooks/use-action";
import { removeWorkspaceGoal, saveWorkspaceGoal } from "./workspace-goal-action";
import {
  goalAllowed,
  goalMetrics,
  goalPeriods,
  goalScopes,
  type GoalList,
  type GoalMetric,
  type GoalPeriod,
  type GoalScope,
} from "./workspace-goal-model";

export function WorkspaceGoalForm({ org, options }: { org: string; options: NonNullable<GoalList["options"]> }) {
  const t = useTranslations("workspaceGoals");
  const [metric, setMetric] = useState<GoalMetric>("leads");
  const [period, setPeriod] = useState<GoalPeriod>("month");
  const [scope, setScope] = useState<GoalScope>("organization");
  const [ref, setRef] = useState("");
  const [next, setNext] = useState(false);
  const [target, setTarget] = useState("");
  const { run, pending } = useAction();
  const allowed = goalAllowed(metric, period, scope);
  const choices = scope === "organization" ? null : options[scope];
  const ready = allowed && Boolean(target) && (!choices || choices.some((choice) => choice.id === ref));
  return (
    <form
      className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3"
      onSubmit={(event) => {
        event.preventDefault();
        if (ready)
          void run(() => saveWorkspaceGoal({ org, metric, period, scope, ref: choices ? ref : null, next, target }), {
            onSuccess: () => setTarget(""),
          });
      }}
    >
      <FormField label={t("metricLabel")} required>
        <Select
          value={metric}
          options={goalMetrics.map((value) => ({ value, label: t(`metric.${value}`) }))}
          onChange={(event) => setMetric(event.target.value as GoalMetric)}
        />
      </FormField>
      <FormField label={t("periodLabel")} required>
        <Select
          value={period}
          options={goalPeriods.map((value) => ({ value, label: t(`period.${value}`) }))}
          onChange={(event) => setPeriod(event.target.value as GoalPeriod)}
        />
      </FormField>
      <FormField label={t("whenLabel")} required>
        <Select
          value={next ? "next" : "current"}
          options={(["current", "next"] as const).map((value) => ({ value, label: t(`when.${value}`) }))}
          onChange={(event) => setNext(event.target.value === "next")}
        />
      </FormField>
      <FormField label={t("scopeLabel")} required>
        <Select
          value={scope}
          options={goalScopes.map((value) => ({ value, label: t(`scope.${value}`) }))}
          onChange={(event) => {
            setScope(event.target.value as GoalScope);
            setRef("");
          }}
        />
      </FormField>
      {choices ? (
        <FormField label={t(`scope.${scope}`)} required>
          <Select
            value={ref}
            placeholder={t("choose")}
            options={choices.map((choice) => ({ value: choice.id, label: choice.name }))}
            onChange={(event) => setRef(event.target.value)}
          />
        </FormField>
      ) : null}
      <FormField label={t("targetLabel")} required>
        <Input
          type="number"
          required
          min={metric === "revenue" ? "0.01" : "1"}
          max="999999999999"
          step={metric === "revenue" ? "0.01" : "1"}
          value={target}
          onChange={(event) => setTarget(event.target.value)}
        />
      </FormField>
      <div className="space-y-2 sm:col-span-2 xl:col-span-3">
        {!allowed ? (
          <p role="status" className="text-sm text-muted">
            {t(metric === "revenue" ? "revenueElsewhere" : "pipelineMetrics")}
          </p>
        ) : null}
        <Button type="submit" size="sm" loading={pending} disabled={!ready}>
          {t("save")}
        </Button>
      </div>
    </form>
  );
}

export function RemoveGoalButton({ org, id, name }: { org: string; id: string; name: string }) {
  const t = useTranslations("workspaceGoals");
  const tc = useTranslations("common");
  const { run, pending } = useAction();
  return (
    <ConfirmDialog
      title={t("removeTitle")}
      body={t("removeBody", { name })}
      confirmLabel={t("remove")}
      cancelLabel={tc("cancel")}
      destructive
      trigger={
        <Button type="button" size="sm" variant="ghost" disabled={pending}>
          {t("remove")}
        </Button>
      }
      onConfirm={() => run(() => removeWorkspaceGoal({ org, id }))}
    />
  );
}
