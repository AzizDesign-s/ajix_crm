"use client";

import { BellRing, CheckSquare, Filter, Mail, PencilLine, Tag, UserCheck, Zap, type LucideIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import type { ReactNode } from "react";
import type { AutomationValue } from "./builder";

export const actionIcons: Record<string, LucideIcon> = {
  assign_owner: UserCheck,
  create_task: CheckSquare,
  notify: BellRing,
  send_email: Mail,
  update_field: PencilLine,
  add_tag: Tag,
};

function Stage({
  icon: Icon,
  label,
  children,
  last,
}: {
  icon: LucideIcon;
  label: string;
  children: ReactNode;
  last?: boolean;
}) {
  return (
    <li className="relative flex gap-3 pb-5 last:pb-0">
      {last ? null : <span aria-hidden className="absolute start-4 top-9 bottom-0 w-px bg-border-strong" />}
      <span aria-hidden className="grid size-8 shrink-0 place-items-center rounded-lg bg-surface-muted text-primary">
        <Icon className="size-4" />
      </span>
      <div className="min-w-0 flex-1 text-sm">
        <h3 className="text-xs font-medium text-muted">{label}</h3>
        {children}
      </div>
    </li>
  );
}

/** The rule in plain words, kept in step with the form. */
export function AutomationSummary({
  value,
  nameOf,
}: {
  value: AutomationValue;
  /** The readable name of a stored value, for example a person instead of an identifier. */
  nameOf: (field: string, value: string) => string;
}) {
  const t = useTranslations("automation");
  const detail = (action: AutomationValue["actions"][number]) => {
    if (action.type === "create_task") return String(action.subject ?? "");
    if (action.type === "notify") return String(action.title ?? "");
    if (action.type === "update_field")
      return `${t(`fields.${action.field}` as "fields.priority")}: ${nameOf(String(action.field), String(action.value ?? ""))}`;
    const [field, stored] = Object.entries(action).find(([key]) => key !== "type") ?? ["", ""];
    return nameOf(field, String(stored));
  };
  return (
    <ol>
      <Stage icon={Zap} label={t("trigger")}>
        <p className="font-medium">{t(`triggers.${value.trigger_event}` as "triggers.lead.created")}</p>
      </Stage>
      <Stage icon={Filter} label={t("conditions")}>
        {value.conditions.length ? (
          <ul className="space-y-1">
            {value.conditions.map((condition, index) => (
              <li key={index} className="break-words">
                {t(`fields.${condition.field}` as "fields.priority")}{" "}
                <span className="text-muted">{t(`operators.${condition.operator}` as "operators.eq")}</span>{" "}
                {condition.operator.startsWith("is_") ? null : (
                  <bdi className="font-medium">{nameOf(condition.field, condition.value ?? "") || "…"}</bdi>
                )}
              </li>
            ))}
          </ul>
        ) : (
          <p>{t("noConditions")}</p>
        )}
      </Stage>
      {value.actions.map((action, index) => (
        <Stage
          key={index}
          icon={actionIcons[action.type] ?? Zap}
          label={index === 0 ? t("actionsLabel") : t("alsoLabel")}
          last={index === value.actions.length - 1}
        >
          <p className="font-medium">{t(`actionTypes.${action.type}` as "actionTypes.notify")}</p>
          {detail(action) ? (
            <p className="break-words text-muted">
              <bdi>{detail(action)}</bdi>
            </p>
          ) : null}
        </Stage>
      ))}
    </ol>
  );
}
