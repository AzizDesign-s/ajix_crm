"use client";

import { Copy, Plus, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Checkbox, Switch } from "@/components/ui/controls";
import { Alert } from "@/components/ui/feedback";
import { FormField } from "@/components/ui/form-field";
import { Input, Textarea } from "@/components/ui/input";
import { ConfirmDialog } from "@/components/ui/overlay";
import { Select, type Option } from "@/components/ui/select";
import { useAction } from "@/hooks/use-action";
import { useRouter } from "@/i18n/navigation";
import { WorkflowPreview } from "./workflow-preview";
import { deleteAutomation, duplicateAutomation, saveAutomation, toggleAutomation } from "./actions";

const TRIGGERS = [
  "lead.created",
  "lead.assigned",
  "lead.status_changed",
  "deal.created",
  "deal.stage_changed",
  "quotation.approved",
  "task.overdue",
] as const;
const FIELDS = [
  "source_key",
  "status_key",
  "priority",
  "score",
  "estimated_value",
  "value",
  "owner_id",
  "stage_id",
  "pipeline_id",
  "total",
] as const;
const OPERATORS = ["eq", "neq", "gt", "gte", "lt", "lte", "is_empty", "is_not_empty"] as const;
const ACTIONS = ["assign_owner", "create_task", "notify", "send_email", "update_field", "add_tag"] as const;

type Condition = { field: string; operator: string; value?: string };
type Action = Record<string, string | number> & { type: string };

export type AutomationValue = {
  name: string;
  description: string;
  trigger_event: string;
  conditions: Condition[];
  actions: Action[];
  is_active: boolean;
  max_runs_per_hour: number;
};

function defaultsFor(type: string): Action {
  switch (type) {
    case "create_task":
      return { type, subject: "", due_in_hours: 24, priority: "medium" };
    case "notify":
      return { type, title: "", body: "" };
    case "update_field":
      return { type, field: "priority", value: "high" };
    case "assign_owner":
      return { type, user_id: "" };
    case "send_email":
      return { type, template_id: "" };
    default:
      return { type, tag_id: "" };
  }
}

export function AutomationBuilder({
  id,
  initial,
  members,
  templates,
  tags,
}: {
  id?: string;
  initial?: AutomationValue;
  members: Option[];
  templates: Option[];
  tags: Option[];
}) {
  const t = useTranslations("automation");
  const tc = useTranslations("common");
  const tp = useTranslations("priority");
  const tl = useTranslations("leads");
  const names = useTranslations("accessNames.field");
  const router = useRouter();
  const { run, pending } = useAction();
  const [value, setValue] = useState<AutomationValue>(
    initial ?? {
      name: "",
      description: "",
      trigger_event: "lead.created",
      conditions: [],
      actions: [defaultsFor("notify")],
      is_active: false,
      max_runs_per_hour: 200,
    },
  );
  const set = <K extends keyof AutomationValue>(k: K, v: AutomationValue[K]) => setValue((s) => ({ ...s, [k]: v }));
  const setCondition = (i: number, patch: Partial<Condition>) =>
    set(
      "conditions",
      value.conditions.map((c, j) => (j === i ? { ...c, ...patch } : c)),
    );
  const setAction = (i: number, patch: Partial<Action>) =>
    set(
      "actions",
      value.actions.map((a, j) => (j === i ? ({ ...a, ...patch } as Action) : a)),
    );
  const opt = (keys: readonly string[], ns: "triggers" | "operators" | "actionTypes" | "fields") =>
    keys.map((k) => ({ value: k, label: t(`${ns}.${k}` as "triggers.lead.created") }));

  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        void run(() => saveAutomation(value, id), { onSuccess: () => router.push("/app/automation") });
      }}
    >
      <Card>
        <CardBody className="grid gap-4 sm:grid-cols-2">
          <FormField label={tc("name")} required>
            <Input value={value.name} onChange={(e) => set("name", e.target.value)} />
          </FormField>
          <FormField label={t("maxRuns")}>
            <Input
              type="number"
              min={1}
              max={5000}
              value={value.max_runs_per_hour}
              onChange={(e) => set("max_runs_per_hour", Number(e.target.value))}
            />
          </FormField>
          <FormField label={tc("description")} className="sm:col-span-2">
            <Textarea rows={2} value={value.description} onChange={(e) => set("description", e.target.value)} />
          </FormField>
          <div className="sm:col-span-2">
            <Checkbox
              checked={value.is_active}
              onCheckedChange={(v: boolean | "indeterminate") => set("is_active", v === true)}
              label={tc("active")}
            />
          </div>
        </CardBody>
      </Card>

      <Card>
        <CardHeader title={t("trigger")} />
        <CardBody>
          <Select
            value={value.trigger_event}
            onChange={(e) => {
              const v = e.target.value;
              set("trigger_event", v);
            }}
            options={opt(TRIGGERS, "triggers")}
            aria-label={t("trigger")}
          />
        </CardBody>
      </Card>

      <Card>
        <CardHeader
          title={t("conditions")}
          actions={
            <Button
              type="button"
              size="xs"
              variant="outline"
              disabled={value.conditions.length >= 10}
              onClick={() => set("conditions", [...value.conditions, { field: "priority", operator: "eq", value: "" }])}
            >
              <Plus />
              {t("addCondition")}
            </Button>
          }
        />
        <CardBody className="space-y-2">
          {value.conditions.length === 0 ? <p className="text-sm text-muted">—</p> : null}
          {value.conditions.map((c, i) => (
            <div key={i} className="grid gap-2 sm:grid-cols-[1fr_1fr_1fr_auto]">
              <Select
                value={c.field}
                onChange={(e) => {
                  const v = e.target.value;
                  setCondition(i, { field: v });
                }}
                options={opt(FIELDS, "fields")}
                aria-label={t("fieldLabel")}
              />
              <Select
                value={c.operator}
                onChange={(e) => {
                  const v = e.target.value;
                  setCondition(i, { operator: v });
                }}
                options={opt(OPERATORS, "operators")}
                aria-label={t("operator")}
              />
              <Input
                value={c.value ?? ""}
                disabled={c.operator === "is_empty" || c.operator === "is_not_empty"}
                onChange={(e) => setCondition(i, { value: e.target.value })}
                aria-label={tc("value")}
              />
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label={tc("remove")}
                onClick={() =>
                  set(
                    "conditions",
                    value.conditions.filter((_, j) => j !== i),
                  )
                }
              >
                <Trash2 />
              </Button>
            </div>
          ))}
        </CardBody>
      </Card>

      <Card>
        <CardHeader
          title={t("actionsLabel")}
          actions={
            <Button
              type="button"
              size="xs"
              variant="outline"
              disabled={value.actions.length >= 10}
              onClick={() => set("actions", [...value.actions, defaultsFor("create_task")])}
            >
              <Plus />
              {t("addAction")}
            </Button>
          }
        />
        <CardBody className="space-y-3">
          {value.actions.map((a, i) => (
            <div key={i} className="space-y-2 rounded-lg border border-border p-3">
              <div className="flex gap-2">
                <Select
                  className="flex-1"
                  value={a.type}
                  onChange={(e) => {
                    const v = e.target.value;
                    setAction(i, defaultsFor(v));
                  }}
                  options={opt(ACTIONS, "actionTypes")}
                  aria-label={tc("type")}
                />
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label={tc("remove")}
                  disabled={value.actions.length === 1}
                  onClick={() =>
                    set(
                      "actions",
                      value.actions.filter((_, j) => j !== i),
                    )
                  }
                >
                  <Trash2 />
                </Button>
              </div>
              {a.type === "assign_owner" ? (
                <Select
                  value={String(a.user_id ?? "")}
                  onChange={(e) => {
                    const v = e.target.value;
                    setAction(i, { user_id: v });
                  }}
                  options={members}
                  placeholder={tc("owner")}
                  aria-label={tc("owner")}
                />
              ) : null}
              {a.type === "send_email" ? (
                templates.length ? (
                  <Select
                    value={String(a.template_id ?? "")}
                    onChange={(e) => {
                      const v = e.target.value;
                      setAction(i, { template_id: v });
                    }}
                    options={templates}
                    placeholder={t("template")}
                    aria-label={t("template")}
                  />
                ) : (
                  <Alert tone="warning">{t("noTemplates")}</Alert>
                )
              ) : null}
              {a.type === "add_tag" ? (
                <Select
                  value={String(a.tag_id ?? "")}
                  onChange={(e) => {
                    const v = e.target.value;
                    setAction(i, { tag_id: v });
                  }}
                  options={tags}
                  placeholder={tc("tags")}
                  aria-label={tc("tags")}
                />
              ) : null}
              {a.type === "notify" ? (
                <div className="grid gap-2 sm:grid-cols-2">
                  <Input
                    placeholder={t("notifyTitle")}
                    value={String(a.title ?? "")}
                    onChange={(e) => setAction(i, { title: e.target.value })}
                    aria-label={t("notifyTitle")}
                  />
                  <Input
                    placeholder={tc("description")}
                    value={String(a.body ?? "")}
                    onChange={(e) => setAction(i, { body: e.target.value })}
                    aria-label={tc("description")}
                  />
                </div>
              ) : null}
              {a.type === "create_task" ? (
                <div className="grid gap-2 sm:grid-cols-[1fr_120px_140px]">
                  <Input
                    placeholder={t("taskSubject")}
                    value={String(a.subject ?? "")}
                    onChange={(e) => setAction(i, { subject: e.target.value })}
                    aria-label={t("taskSubject")}
                  />
                  <Input
                    type="number"
                    min={0}
                    value={Number(a.due_in_hours ?? 24)}
                    onChange={(e) => setAction(i, { due_in_hours: Number(e.target.value) })}
                    aria-label={t("dueInHours")}
                  />
                  <Select
                    value={String(a.priority ?? "medium")}
                    onChange={(e) => {
                      const v = e.target.value;
                      setAction(i, { priority: v });
                    }}
                    options={(["low", "medium", "high", "urgent"] as const).map((p) => ({ value: p, label: tp(p) }))}
                    aria-label={tc("priority")}
                  />
                </div>
              ) : null}
              {a.type === "update_field" ? (
                <div className="grid gap-2 sm:grid-cols-2">
                  <Select
                    value={String(a.field ?? "priority")}
                    onChange={(e) => {
                      const v = e.target.value;
                      setAction(i, { field: v });
                    }}
                    options={[
                      { value: "priority", label: tc("priority") },
                      { value: "score", label: names("score") },
                      { value: "status_key", label: tl("status") },
                      { value: "probability", label: names("probability") },
                    ]}
                    aria-label={t("fieldLabel")}
                  />
                  <Input
                    value={String(a.value ?? "")}
                    onChange={(e) => setAction(i, { value: e.target.value })}
                    aria-label={tc("value")}
                  />
                </div>
              ) : null}
            </div>
          ))}
          <p className="text-xs text-muted">{t("loopNote")}</p>
        </CardBody>
      </Card>

      <WorkflowPreview value={value} members={members} templates={templates} tags={tags} />
      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" onClick={() => router.push("/app/automation")}>
          {tc("cancel")}
        </Button>
        <Button type="submit" loading={pending}>
          {tc("save")}
        </Button>
      </div>
    </form>
  );
}

export function AutomationRowActions({
  id,
  name,
  active,
  canManage,
}: {
  id: string;
  name: string;
  active: boolean;
  canManage: boolean;
}) {
  const confirmText = useTranslations("confirmActions");
  const tc = useTranslations("common");
  const t = useTranslations("automation");
  const { run, pending } = useAction();
  return (
    <span className="flex items-center gap-2">
      <Switch
        checked={active}
        disabled={!canManage || pending}
        onCheckedChange={(v) => void run(() => toggleAutomation(id, v))}
        aria-label={tc("active")}
      />
      {canManage ? (
        <Button
          size="icon-sm"
          variant="ghost"
          aria-label={t("duplicate")}
          title={t("duplicate")}
          disabled={pending}
          onClick={() => void run(() => duplicateAutomation(id), { successMessage: t("duplicated") })}
        >
          <Copy />
        </Button>
      ) : null}
      {canManage ? (
        <ConfirmDialog
          destructive
          title={confirmText("workflow.title", { name })}
          body={confirmText("workflow.body")}
          confirmLabel={tc("delete")}
          cancelLabel={tc("cancel")}
          trigger={
            <Button size="icon-sm" variant="ghost" aria-label={tc("delete")} disabled={pending}>
              <Trash2 />
            </Button>
          }
          onConfirm={() => run(() => deleteAutomation(id))}
        />
      ) : null}
    </span>
  );
}
