"use client";

import { Copy, Plus, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Switch } from "@/components/ui/controls";
import { Alert } from "@/components/ui/feedback";
import { FormField } from "@/components/ui/form-field";
import { Input, Textarea } from "@/components/ui/input";
import { ConfirmDialog } from "@/components/ui/overlay";
import { Select, type Option } from "@/components/ui/select";
import { useAction } from "@/hooks/use-action";
import { useRouter } from "@/i18n/navigation";
import { cn } from "@/lib/utils";
import { AutomationSummary } from "./automation-summary";
import { READY_ACTIONS, READY_FIELDS, READY_TRIGGERS, automationProblem } from "./automation-readiness";
import { WorkflowPreview } from "./workflow-preview";
import { automationFields } from "./workflow-preview-model";
import { deleteAutomation, duplicateAutomation, saveAutomation, toggleAutomation } from "./actions";

// Only what can really run is offered. A rule saved earlier with something else still shows it.
const TRIGGERS = [...READY_TRIGGERS, "task.overdue"] as const;
const OPERATORS = ["eq", "neq", "gt", "gte", "lt", "lte", "is_empty", "is_not_empty"] as const;
const keep = (offered: readonly string[], current: unknown) =>
  typeof current === "string" && current && !offered.includes(current) ? [...offered, current] : offered;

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
  choices = {},
  companion,
  gate = null,
}: {
  id?: string;
  initial?: AutomationValue;
  members: Option[];
  templates: Option[];
  tags: Option[];
  /** Named values for fields that store a key, so nobody has to type one. */
  choices?: Record<string, Option[]>;
  /** Shown above the summary, for example the AJIX panel on a new automation. */
  companion?: ReactNode;
  /** What this person must do before any rule can be switched on. Drafts can always be saved. */
  gate?: ReactNode;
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
  const priorities = (["low", "medium", "high", "urgent"] as const).map((p) => ({ value: p, label: tp(p) }));
  const named: Record<string, Option[]> = {
    ...choices,
    priority: priorities,
    owner_id: members,
    user_id: members,
    template_id: templates,
    tag_id: tags,
  };
  const nameOf = (field: string, stored: string) =>
    named[field]?.find((option) => option.value === stored)?.label ?? stored;
  const fields = automationFields(value.trigger_event).filter((field) =>
    (READY_FIELDS as readonly string[]).includes(field),
  );
  const problem = automationProblem(value);

  return (
    <form
      data-create-frame={companion ? "" : undefined}
      className="grid min-w-0 grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,1fr)_20rem] xl:grid-cols-[minmax(0,1fr)_23rem] xl:gap-6"
      onSubmit={(e) => {
        e.preventDefault();
        void run(() => saveAutomation(value, id), { onSuccess: () => router.push("/app/automation") });
      }}
    >
      <aside
        className={cn("grid min-w-0 gap-4 lg:sticky lg:top-24 lg:order-last", companion ? undefined : "max-lg:hidden")}
      >
        {companion}
        <Card className="max-lg:hidden">
          <CardHeader title={t("summaryTitle")} description={t("summaryNote")} />
          <CardBody>
            <AutomationSummary value={value} nameOf={nameOf} />
          </CardBody>
        </Card>
      </aside>
      <div className="min-w-0 space-y-4">
        <Card>
          <CardBody className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_11rem]">
            <FormField label={tc("name")} required>
              <Input value={value.name} maxLength={120} onChange={(e) => set("name", e.target.value)} />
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
            <div className="border-t border-border pt-4 sm:col-span-2">
              <Switch
                checked={value.is_active}
                disabled={!value.is_active && Boolean(problem || gate)}
                onCheckedChange={(v) => set("is_active", v)}
                label={tc("active")}
                description={t("activeHint")}
              />
              {problem ? (
                <Alert tone="info" className="mt-3">
                  {t(`problem.${problem}`)}
                </Alert>
              ) : gate ? (
                <div className="mt-3">{gate}</div>
              ) : null}
            </div>
          </CardBody>
        </Card>

        <ol className="space-y-4">
          <Step number={1} title={t("trigger")} description={t("triggerHint")}>
            <Select
              value={value.trigger_event}
              onChange={(e) => {
                const v = e.target.value;
                set("trigger_event", v);
              }}
              options={opt(keep(TRIGGERS, value.trigger_event), "triggers")}
              aria-label={t("trigger")}
            />
          </Step>

          <Step
            number={2}
            title={t("conditions")}
            description={t("conditionsHint")}
            actions={
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={value.conditions.length >= 10}
                onClick={() =>
                  set("conditions", [
                    ...value.conditions,
                    { field: fields.includes("priority") ? "priority" : fields[0]!, operator: "eq", value: "" },
                  ])
                }
              >
                <Plus />
                {t("addCondition")}
              </Button>
            }
          >
            {value.conditions.length === 0 ? (
              <p className="rounded-lg border border-dashed border-border-strong px-4 py-3 text-sm text-muted">
                {t("noConditions")}
              </p>
            ) : (
              <ul className="space-y-3">
                {value.conditions.map((c, i) => {
                  const empty = c.operator === "is_empty" || c.operator === "is_not_empty";
                  return (
                    <li
                      key={i}
                      className="grid items-end gap-3 rounded-lg bg-surface-muted p-3 sm:grid-cols-[1fr_1fr_1fr_auto]"
                    >
                      <FormField label={t("fieldLabel")}>
                        <Select
                          value={c.field}
                          onChange={(e) => {
                            const v = e.target.value;
                            setCondition(i, { field: v, value: "" });
                          }}
                          options={opt(keep(fields, c.field), "fields")}
                        />
                      </FormField>
                      <FormField label={t("operator")}>
                        <Select
                          value={c.operator}
                          onChange={(e) => {
                            const v = e.target.value;
                            setCondition(i, { operator: v });
                          }}
                          options={opt(OPERATORS, "operators")}
                        />
                      </FormField>
                      <FormField label={tc("value")}>
                        {named[c.field]?.length && (c.operator === "eq" || c.operator === "neq") ? (
                          <Select
                            value={c.value ?? ""}
                            placeholder={t("chooseValue")}
                            options={withCurrent(named[c.field]!, c.value)}
                            onChange={(e) => {
                              const v = e.target.value;
                              setCondition(i, { value: v });
                            }}
                          />
                        ) : (
                          <Input
                            value={empty ? "" : (c.value ?? "")}
                            disabled={empty}
                            onChange={(e) => setCondition(i, { value: e.target.value })}
                          />
                        )}
                      </FormField>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="justify-self-end"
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
                    </li>
                  );
                })}
              </ul>
            )}
          </Step>

          <Step
            number={3}
            title={t("actionsLabel")}
            description={t("actionsHint")}
            last
            actions={
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={value.actions.length >= 10}
                onClick={() => set("actions", [...value.actions, defaultsFor("create_task")])}
              >
                <Plus />
                {t("addAction")}
              </Button>
            }
          >
            <ul className="space-y-3">
              {value.actions.map((a, i) => (
                <li key={i} className="space-y-3 rounded-lg bg-surface-muted p-3">
                  <div className="flex items-end gap-2">
                    <FormField label={tc("type")} className="min-w-0 flex-1">
                      <Select
                        value={a.type}
                        onChange={(e) => {
                          const v = e.target.value;
                          setAction(i, defaultsFor(v));
                        }}
                        options={opt(keep(READY_ACTIONS, a.type), "actionTypes")}
                      />
                    </FormField>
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
                    <FormField label={tc("owner")} required>
                      <Select
                        value={String(a.user_id ?? "")}
                        onChange={(e) => {
                          const v = e.target.value;
                          setAction(i, { user_id: v });
                        }}
                        options={members}
                        placeholder={t("chooseValue")}
                      />
                    </FormField>
                  ) : null}
                  {a.type === "send_email" ? (
                    templates.length ? (
                      <FormField label={t("template")} required>
                        <Select
                          value={String(a.template_id ?? "")}
                          onChange={(e) => {
                            const v = e.target.value;
                            setAction(i, { template_id: v });
                          }}
                          options={templates}
                          placeholder={t("chooseValue")}
                        />
                      </FormField>
                    ) : (
                      <Alert tone="warning">{t("noTemplates")}</Alert>
                    )
                  ) : null}
                  {a.type === "add_tag" ? (
                    <FormField label={tc("tags")} required>
                      <Select
                        value={String(a.tag_id ?? "")}
                        onChange={(e) => {
                          const v = e.target.value;
                          setAction(i, { tag_id: v });
                        }}
                        options={tags}
                        placeholder={t("chooseValue")}
                      />
                    </FormField>
                  ) : null}
                  {a.type === "notify" ? (
                    <div className="grid gap-3 sm:grid-cols-2">
                      <FormField label={t("notifyTitle")} required>
                        <Input
                          maxLength={200}
                          value={String(a.title ?? "")}
                          onChange={(e) => setAction(i, { title: e.target.value })}
                        />
                      </FormField>
                      <FormField label={tc("description")}>
                        <Input
                          maxLength={1000}
                          value={String(a.body ?? "")}
                          onChange={(e) => setAction(i, { body: e.target.value })}
                        />
                      </FormField>
                    </div>
                  ) : null}
                  {a.type === "create_task" ? (
                    <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_7rem_9rem]">
                      <FormField label={t("taskSubject")} required>
                        <Input
                          maxLength={300}
                          value={String(a.subject ?? "")}
                          onChange={(e) => setAction(i, { subject: e.target.value })}
                        />
                      </FormField>
                      <FormField label={t("dueInHours")}>
                        <Input
                          type="number"
                          min={1}
                          max={720}
                          value={Number(a.due_in_hours ?? 24)}
                          onChange={(e) => setAction(i, { due_in_hours: Number(e.target.value) })}
                        />
                      </FormField>
                      <FormField label={tc("priority")}>
                        <Select
                          value={String(a.priority ?? "medium")}
                          onChange={(e) => {
                            const v = e.target.value;
                            setAction(i, { priority: v });
                          }}
                          options={priorities}
                        />
                      </FormField>
                    </div>
                  ) : null}
                  {a.type === "update_field" ? (
                    <div className="grid gap-3 sm:grid-cols-2">
                      <FormField label={t("fieldLabel")}>
                        <Select
                          value={String(a.field ?? "priority")}
                          onChange={(e) => {
                            const v = e.target.value;
                            setAction(i, { field: v, value: "" });
                          }}
                          options={[
                            { value: "priority", label: tc("priority") },
                            { value: "score", label: names("score") },
                            { value: "status_key", label: tl("status") },
                            { value: "probability", label: names("probability") },
                          ].filter((option) => option.value === "priority" || option.value === a.field)}
                        />
                      </FormField>
                      <FormField label={tc("value")} required>
                        {named[String(a.field)]?.length ? (
                          <Select
                            value={String(a.value ?? "")}
                            placeholder={t("chooseValue")}
                            options={withCurrent(named[String(a.field)]!, String(a.value ?? ""))}
                            onChange={(e) => {
                              const v = e.target.value;
                              setAction(i, { value: v });
                            }}
                          />
                        ) : (
                          <Input
                            value={String(a.value ?? "")}
                            onChange={(e) => setAction(i, { value: e.target.value })}
                          />
                        )}
                      </FormField>
                    </div>
                  ) : null}
                </li>
              ))}
            </ul>
          </Step>
        </ol>

        <WorkflowPreview value={value} members={members} templates={templates} tags={tags} choices={named} />
        <div
          data-save-bar=""
          className="sticky bottom-(--float-gap) z-8 flex justify-end gap-2 rounded-xl border border-border bg-surface px-5 py-3 shadow-float max-sm:static"
        >
          <Button type="button" variant="outline" onClick={() => router.push("/app/automation")}>
            {tc("cancel")}
          </Button>
          <Button type="submit" loading={pending}>
            {tc("save")}
          </Button>
        </div>
      </div>
    </form>
  );
}

/** A value saved earlier stays visible even when it is no longer offered. */
function withCurrent(options: Option[], current: string | undefined): Option[] {
  return current && !options.some((option) => option.value === current)
    ? [...options, { value: current, label: current }]
    : options;
}

/** One stage of the rule. The numbers matter here: a rule is read from top to bottom. */
function Step({
  number,
  title,
  description,
  actions,
  last,
  children,
}: {
  number: number;
  title: string;
  description: string;
  actions?: ReactNode;
  last?: boolean;
  children: ReactNode;
}) {
  return (
    <li className="relative">
      {last ? null : <span aria-hidden className="absolute start-9 top-full h-4 w-0.5 bg-action" />}
      <Card>
        <CardHeader
          title={
            <span className="flex items-center gap-2.5">
              <span
                aria-hidden
                className="grid size-7 shrink-0 place-items-center rounded-full bg-(image:--action-gradient) text-13 text-action-foreground"
              >
                {number}
              </span>
              {title}
            </span>
          }
          description={description}
          actions={actions}
        />
        <CardBody>{children}</CardBody>
      </Card>
    </li>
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
