"use client";

import { Trash2 } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Alert } from "@/components/ui/feedback";
import { FormField } from "@/components/ui/form-field";
import { Input, Textarea } from "@/components/ui/input";
import { useAction } from "@/hooks/use-action";
import type { RecordScope } from "@/lib/permissions";
import { deleteRoleAction, saveRoleAction } from "./actions";

export type PermissionDef = {
  key: string;
  module_key: string;
  action: string;
  description: string;
  supports_scope: boolean;
};
export type FieldRule = { entity: string; field: string; access: "hidden" | "read" | "edit" };

const FIELD_CATALOGUE: { entity: string; fields: string[] }[] = [
  { entity: "lead", fields: ["email", "phone", "whatsapp", "estimated_value", "score", "description", "owner_id"] },
  { entity: "contact", fields: ["email", "phone", "whatsapp", "owner_id"] },
  { entity: "company", fields: ["annual_revenue", "tax_registration_number", "owner_id"] },
  { entity: "deal", fields: ["value", "probability", "owner_id"] },
  { entity: "product", fields: ["unit_price", "max_discount_percent"] },
];

export function RoleEditor({
  roleId,
  initial,
  permissions,
  myScopes,
  isSuperuser,
  myRank,
  readOnly,
  modules,
}: {
  roleId: string | null;
  initial: {
    name: string;
    description: string;
    rank: number;
    grants: Record<string, RecordScope>;
    fieldRules: FieldRule[];
    isSystem: boolean;
    isSuperuser: boolean;
  };
  permissions: PermissionDef[];
  myScopes: Record<string, RecordScope>;
  isSuperuser: boolean;
  myRank: number;
  readOnly: boolean;
  modules: Record<string, string>;
}) {
  const t = useTranslations("roles");
  const tc = useTranslations("common");
  const locale = useLocale();
  const router = useRouter();
  const { run, pending } = useAction();
  const [name, setName] = useState(initial.name);
  const [description, setDescription] = useState(initial.description);
  const [rank, setRank] = useState(initial.rank);
  const [grants, setGrants] = useState<Record<string, RecordScope | "">>(initial.grants);
  const [rules, setRules] = useState<FieldRule[]>(initial.fieldRules);

  const grouped = useMemo(() => {
    const map = new Map<string, PermissionDef[]>();
    for (const p of permissions) map.set(p.module_key, [...(map.get(p.module_key) ?? []), p]);
    return [...map.entries()];
  }, [permissions]);

  const order: RecordScope[] = ["own", "team", "all"];
  const allowed = (key: string): RecordScope[] => {
    if (isSuperuser) return order;
    const mine = myScopes[key];
    if (!mine) return [];
    return order.slice(0, order.indexOf(mine) + 1);
  };
  const disabled = readOnly || initial.isSuperuser;
  const ruleOf = (entity: string, field: string) =>
    rules.find((r) => r.entity === entity && r.field === field)?.access ?? "edit";
  const setRule = (entity: string, field: string, access: FieldRule["access"]) =>
    setRules((list) => [
      ...list.filter((r) => !(r.entity === entity && r.field === field)),
      ...(access === "edit" ? [] : [{ entity, field, access }]),
    ]);

  return (
    <div className="space-y-4">
      {initial.isSuperuser ? <Alert tone="info">{t("superuser")}</Alert> : null}
      <Alert>{t("delegationNote")}</Alert>
      <Card>
        <CardBody className="grid gap-4 sm:grid-cols-[1fr_140px]">
          <FormField label={tc("name")} required>
            <Input value={name} onChange={(e) => setName(e.target.value)} disabled={disabled} />
          </FormField>
          <FormField label={t("rank")} hint={t("rankHint", { rank: isSuperuser ? 100 : myRank })}>
            <Input
              type="number"
              min={0}
              max={isSuperuser ? 99 : myRank - 1}
              value={rank}
              onChange={(e) => setRank(Number(e.target.value))}
              disabled={disabled || initial.isSystem}
            />
          </FormField>
          <FormField label={tc("description")} className="sm:col-span-2">
            <Textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              disabled={disabled}
            />
          </FormField>
        </CardBody>
      </Card>

      <Card>
        <CardHeader title={t("permission")} />
        <div className="divide-y divide-border">
          {grouped.map(([module, perms]) => (
            <fieldset key={module} className="px-5 py-4">
              <legend className="mb-2 text-xs font-semibold tracking-wide text-muted uppercase">
                {modules[module] ?? module}
              </legend>
              <div className="grid gap-2 md:grid-cols-2">
                {perms.map((p) => {
                  const options = allowed(p.key);
                  const value = grants[p.key] ?? "";
                  return (
                    <label
                      key={p.key}
                      className="flex items-center justify-between gap-3 rounded-lg border border-border px-3 py-2 text-sm"
                    >
                      <span className="min-w-0">
                        <span className="block font-medium">{p.description}</span>
                        <span className="font-mono text-2xs text-subtle">{p.key}</span>
                      </span>
                      <select
                        className="h-8 shrink-0 rounded-md border border-border-strong bg-surface px-2 text-xs disabled:opacity-50"
                        value={value}
                        disabled={disabled || options.length === 0}
                        aria-label={p.key}
                        onChange={(e) => setGrants((g) => ({ ...g, [p.key]: e.target.value as RecordScope | "" }))}
                      >
                        <option value="">{t("notGranted")}</option>
                        {p.supports_scope
                          ? options.map((s) => (
                              <option key={s} value={s}>
                                {s === "own" ? t("scopeOwn") : s === "team" ? t("scopeTeam") : t("scopeAll")}
                              </option>
                            ))
                          : options.includes("all")
                            ? [
                                <option key="all" value="all">
                                  ✓
                                </option>,
                              ]
                            : null}
                      </select>
                    </label>
                  );
                })}
              </div>
            </fieldset>
          ))}
        </div>
      </Card>

      <Card>
        <CardHeader title={t("fieldRules")} />
        <div className="divide-y divide-border">
          {FIELD_CATALOGUE.map((group) => (
            <div key={group.entity} className="grid gap-2 px-5 py-3 sm:grid-cols-[120px_1fr]">
              <p className="text-sm font-medium capitalize">{group.entity}</p>
              <div className="flex flex-wrap gap-2">
                {group.fields.map((field) => (
                  <label
                    key={field}
                    className="flex items-center gap-2 rounded-md border border-border px-2 py-1 text-xs"
                  >
                    <span className="font-mono">{field}</span>
                    <select
                      className="rounded border border-border-strong bg-surface px-1 py-0.5"
                      value={ruleOf(group.entity, field)}
                      disabled={disabled}
                      onChange={(e) => setRule(group.entity, field, e.target.value as FieldRule["access"])}
                      aria-label={`${group.entity}.${field}`}
                    >
                      <option value="edit">{t("fieldEdit")}</option>
                      <option value="read">{t("fieldRead")}</option>
                      <option value="hidden">{t("fieldHidden")}</option>
                    </select>
                  </label>
                ))}
              </div>
            </div>
          ))}
        </div>
      </Card>

      {!disabled ? (
        <div className="sticky bottom-0 flex justify-between gap-2 border-t border-border bg-background/90 py-3 backdrop-blur">
          {roleId && !initial.isSystem ? (
            <Button
              variant="danger-outline"
              onClick={() =>
                window.confirm(tc("areYouSure")) &&
                void run(() => deleteRoleAction(roleId), { onSuccess: () => router.push(`/${locale}/app/roles`) })
              }
            >
              <Trash2 />
              {tc("delete")}
            </Button>
          ) : (
            <span />
          )}
          <Button
            loading={pending}
            disabled={!name.trim()}
            onClick={() =>
              void run(
                () =>
                  saveRoleAction(roleId, {
                    name,
                    description,
                    rank,
                    permissions: Object.entries(grants)
                      .filter(([, s]) => s)
                      .map(([key, scope]) => ({ key, scope })),
                    fieldRules: rules,
                  }),
                { onSuccess: (r) => router.push(`/${locale}/app/roles/${r.id}`) },
              )
            }
          >
            {tc("save")}
          </Button>
        </div>
      ) : null}
    </div>
  );
}
