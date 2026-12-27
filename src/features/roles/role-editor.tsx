"use client";

import { Trash2 } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Alert, EmptyState } from "@/components/ui/feedback";
import { FormField } from "@/components/ui/form-field";
import { fieldClass } from "@/components/ui/field-class";
import { Input, SearchInput, Textarea } from "@/components/ui/input";
import { useAction } from "@/hooks/use-action";
import type { RecordScope } from "@/lib/permissions";
import { cn } from "@/lib/utils";
import { deleteRoleAction, saveRoleAction } from "./actions";
import {
  costReadPermission,
  costUpdatePermission,
  isProductCostPermission,
  productCostPermissionScope,
} from "@/features/products/workspace-product-cost-permissions";
import { RoleConflicts } from "./role-conflicts";
import { roleConflicts } from "./role-conflicts-model";
import { buildRoleTemplate, ROLE_TEMPLATE_KEYS, type RoleTemplateKey } from "./role-templates";

import { entityName, fieldName, permissionName } from "./access-names";

export type PermissionDef = {
  key: string;
  module_key: string;
  action: string;
  description: string;
  supports_scope: boolean;
};
export type FieldRule = { entity: string; field: string; access: "hidden" | "read" | "edit" };

const FIELD_CATALOGUE: { entity: string; fields: string[] }[] = [
  {
    entity: "lead",
    fields: [
      "email",
      "phone",
      "whatsapp",
      "estimated_value",
      "score",
      "temperature",
      "branch_id",
      "tags",
      "description",
      "owner_id",
    ],
  },
  { entity: "contact", fields: ["email", "phone", "whatsapp", "owner_id", "photo"] },
  { entity: "company", fields: ["annual_revenue", "tax_registration_number", "owner_id", "logo"] },
  { entity: "deal", fields: ["value", "probability", "owner_id", "competitors"] },
  { entity: "product", fields: ["unit_price", "max_discount_percent"] },
  { entity: "quotation", fields: ["pricing", "internal_notes"] },
  { entity: "activity", fields: ["outcome", "participants"] },
  { entity: "employee", fields: ["employee_code", "work_phone"] },
];

export function RoleEditor({
  roleId,
  fromDraft = false,
  costDelegationMfa = false,
  costDelegationCanWrite = false,
  initial,
  permissions,
  myScopes,
  myRules = [],
  isSuperuser,
  myRank,
  readOnly,
  modules,
}: {
  roleId: string | null;
  fromDraft?: boolean;
  costDelegationMfa?: boolean;
  costDelegationCanWrite?: boolean;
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
  /** The editing person's own field limits, which they cannot lift for others. */
  myRules?: FieldRule[];
  isSuperuser: boolean;
  myRank: number;
  readOnly: boolean;
  modules: Record<string, string>;
}) {
  const t = useTranslations("roles");
  const names = useTranslations("accessNames");
  const temperature = useTranslations("leadTemperature");
  const leadBranch = useTranslations("leadBranch");
  const directoryTags = useTranslations("directoryTags");
  const dealCompetitors = useTranslations("dealCompetitors");
  const recordImage = useTranslations("recordImage");
  const tc = useTranslations("common");
  const locale = useLocale();
  const router = useRouter();
  const { run, pending } = useAction();
  const [name, setName] = useState(initial.name);
  const [description, setDescription] = useState(initial.description);
  const [rank, setRank] = useState(initial.rank);
  const [grants, setGrants] = useState<Record<string, RecordScope | "">>(initial.grants);
  // A full-access role holds every permission without storing any, so it is shown that way.
  const grantedIn = (perms: { key: string }[]) =>
    initial.isSuperuser ? perms.length : perms.filter((p) => grants[p.key]).length;
  const [rules, setRules] = useState<FieldRule[]>(initial.fieldRules);

  const grouped = useMemo(() => {
    const map = new Map<string, PermissionDef[]>();
    for (const p of permissions) map.set(p.module_key, [...(map.get(p.module_key) ?? []), p]);
    return [...map.entries()];
  }, [permissions]);

  const fieldCatalogue = useMemo(() => {
    const groups = new Map(FIELD_CATALOGUE.map(({ entity, fields }) => [entity, new Set(fields)]));
    if (fromDraft) {
      for (const { entity, field } of initial.fieldRules) {
        const fields = groups.get(entity) ?? new Set<string>();
        fields.add(field);
        groups.set(entity, fields);
      }
    }
    return [...groups].map(([entity, fields]) => ({ entity, fields: [...fields] }));
  }, [fromDraft, initial.fieldRules]);

  const [query, setQuery] = useState("");
  const levels: [RecordScope | "", string][] = [
    ["", t("notGranted")],
    ["own", t("scopeOwn")],
    ["team", t("scopeTeam")],
    ["all", t("scopeAll")],
  ];
  const nameOf = (p: PermissionDef) =>
    isProductCostPermission(p.key)
      ? t(p.key === costReadPermission ? "productCostRead" : "productCostWrite")
      : permissionName(names, p.key, p.description);
  const words = query.trim().toLocaleLowerCase();
  const shownGroups = grouped
    .map(([module, perms]): [string, PermissionDef[]] => [
      module,
      !words || (modules[module] ?? module).toLocaleLowerCase().includes(words)
        ? perms
        : perms.filter((p) => (nameOf(p) + " " + p.key).toLocaleLowerCase().includes(words)),
    ])
    .filter(([, perms]) => perms.length);

  const order: RecordScope[] = ["own", "team", "all"];
  const allowed = (key: string): RecordScope[] => {
    if (isProductCostPermission(key)) {
      if (initial.isSystem || !costDelegationMfa || (key === costUpdatePermission && !costDelegationCanWrite))
        return [];
      if (!isSuperuser) {
        const cap = productCostPermissionScope(key, myScopes);
        if (cap !== "all") return [];
        return order;
      }
    }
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

  const conflicts = initial.isSuperuser
    ? []
    : roleConflicts({
        definitions: permissions,
        grants,
        rules,
        viewer: { superuser: isSuperuser, scopes: myScopes, rules: myRules },
      });
  const conflictLabels = new Map(
    permissions.map(({ key, description: text }) => [key, permissionName(names, key, text)]),
  );

  return (
    <div className="space-y-4">
      {initial.isSuperuser ? <Alert tone="info">{t("superuser")}</Alert> : null}
      {!roleId && !disabled && !fromDraft && (
        <Card>
          <CardHeader title={t("templates.title")} description={t("templates.description")} />
          <CardBody>
            <p className="mb-3 text-xs text-muted">{t("templates.licenseNote")}</p>
            <FormField label={t("templates.choose")}>
              <select
                className={cn(fieldClass, "h-10")}
                defaultValue=""
                onChange={(event) => {
                  const value = event.target.value as RoleTemplateKey;
                  if (!ROLE_TEMPLATE_KEYS.includes(value)) return;
                  setName(t(`templates.names.${value}`));
                  setGrants(buildRoleTemplate(value, permissions, myScopes, isSuperuser));
                }}
              >
                <option value="" disabled>
                  {t("templates.fromScratch")}
                </option>
                {ROLE_TEMPLATE_KEYS.map((key) => (
                  <option key={key} value={key}>
                    {t(`templates.names.${key}`)}
                  </option>
                ))}
              </select>
            </FormField>
          </CardBody>
        </Card>
      )}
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

      <Card className="overflow-clip">
        <CardHeader title={t("permission")} description={t("delegationNote")} />
        {permissions.some((p) => isProductCostPermission(p.key)) ? (
          <p className="border-b border-border px-4 py-3 text-13 text-muted sm:px-5">{t("productCostNote")}</p>
        ) : null}
        <div className="border-b border-border px-4 py-3 sm:px-5">
          <SearchInput
            className="w-full sm:max-w-xs"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onClear={() => setQuery("")}
            placeholder={t("findPermission")}
            aria-label={t("findPermission")}
          />
        </div>
        <div className="lg:grid lg:grid-cols-[13rem_minmax(0,1fr)]">
          <nav aria-label={t("permission")} className="hidden border-e border-border lg:block">
            <ul className="sticky top-(--topbar-height) max-h-[calc(100dvh-var(--topbar-height)-5rem)] scrollbar-thin space-y-0.5 overflow-y-auto p-2">
              {shownGroups.map(([module, perms]) => (
                <li key={module}>
                  <a
                    href={"#permissions-" + module}
                    className="flex min-h-9 items-center justify-between gap-2 rounded-md px-2.5 text-13 text-muted hover:bg-surface-muted hover:text-foreground"
                  >
                    <span className="min-w-0 truncate">{modules[module] ?? module}</span>
                    <span className="shrink-0 text-xs text-subtle tabular-nums" aria-hidden>
                      {grantedIn(perms)}/{perms.length}
                    </span>
                  </a>
                </li>
              ))}
            </ul>
          </nav>
          <div className="min-w-0">
            {!shownGroups.length ? <EmptyState compact className="p-5" title={t("noMatchingPermissions")} /> : null}
            {shownGroups.map(([module, perms]) => (
              <section
                key={module}
                id={"permissions-" + module}
                aria-labelledby={"permissions-" + module + "-title"}
                className="scroll-mt-(--topbar-height) border-b border-border last:border-b-0"
              >
                <div className="sticky top-(--topbar-height) z-10 grid grid-cols-1 items-center gap-x-3 border-b border-border bg-surface-muted px-4 py-2 md:grid-cols-[minmax(0,1fr)_24rem]">
                  <h3 id={"permissions-" + module + "-title"} className="text-sm font-semibold">
                    {modules[module] ?? module}
                    <span className="ms-2 text-xs font-normal text-muted">
                      {t("grantedCount", {
                        granted: grantedIn(perms),
                        total: perms.length,
                      })}
                    </span>
                  </h3>
                  <div aria-hidden className="hidden grid-cols-4 text-center text-xs font-medium text-muted md:grid">
                    {levels.map(([level, label]) => (
                      <span key={level}>{label}</span>
                    ))}
                  </div>
                </div>
                <ul className="divide-y divide-border">
                  {perms.map((p) => {
                    const options = allowed(p.key);
                    const value = initial.isSuperuser ? "all" : (grants[p.key] ?? "");
                    const title = nameOf(p);
                    return (
                      <li
                        key={p.key}
                        className="grid items-center gap-x-3 gap-y-2 px-4 py-2 hover:bg-surface-muted/50 md:grid-cols-[minmax(0,1fr)_24rem]"
                      >
                        <div className="min-w-0">
                          <p className="text-sm">{title}</p>
                          <p className="text-xs text-subtle">
                            <bdi dir="ltr" className="font-mono [overflow-wrap:anywhere]">
                              {p.key}
                            </bdi>
                          </p>
                        </div>
                        <div role="radiogroup" aria-label={title} className="grid grid-cols-4 gap-1">
                          {levels.map(([level, label]) => {
                            const offered = level === "" || level === "all" || p.supports_scope;
                            const locked =
                              disabled || options.length === 0 || (level !== "" && !options.includes(level));
                            const text = level === "all" && !p.supports_scope ? t("allowed") : label;
                            if (!offered && value !== level) return <span key={level} />;
                            return (
                              <label
                                key={level}
                                className={cn(
                                  "flex min-h-9 flex-col items-center justify-center gap-1 rounded-md text-center md:min-h-8",
                                  locked ? "cursor-not-allowed" : "cursor-pointer hover:bg-surface-sunken/60",
                                )}
                              >
                                <input
                                  type="radio"
                                  name={"permission-" + p.key}
                                  value={level || "none"}
                                  className="size-4 accent-(--action-fill) disabled:opacity-60"
                                  checked={value === level}
                                  disabled={locked}
                                  aria-label={text}
                                  onChange={() => setGrants((g) => ({ ...g, [p.key]: level }))}
                                />
                                <span aria-hidden className="text-xs leading-tight text-muted md:hidden">
                                  {text}
                                </span>
                              </label>
                            );
                          })}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </section>
            ))}
          </div>
        </div>
      </Card>

      <Card>
        <CardHeader title={t("fieldRules")} />
        <div className="divide-y divide-border">
          {fieldCatalogue.map((group) => (
            <div key={group.entity} className="grid gap-2 px-5 py-3 sm:grid-cols-[9rem_1fr]">
              <p className="text-sm font-medium capitalize">
                {group.entity === "activity"
                  ? t("activityFieldGroup")
                  : group.entity === "quotation"
                    ? t("quotationFieldGroup")
                    : entityName(names, group.entity)}
              </p>
              <div className="flex flex-wrap gap-2">
                {group.fields.map((field) => (
                  <label
                    key={field}
                    className="flex items-center gap-2 rounded-md bg-surface-muted py-1 ps-3 pe-1 text-13"
                  >
                    <span>
                      {group.entity === "activity"
                        ? t(field === "participants" ? "activityParticipantsField" : "activityOutcomeField")
                        : group.entity === "quotation" && field === "internal_notes"
                          ? t("quotationInternalNoteField")
                          : group.entity === "quotation" && field === "pricing"
                            ? t("quotationPricingField")
                            : group.entity === "lead" && field === "temperature"
                              ? temperature("title")
                              : group.entity === "lead" && field === "branch_id"
                                ? leadBranch("title")
                                : group.entity === "lead" && field === "tags"
                                  ? directoryTags("title")
                                  : group.entity === "deal" && field === "competitors"
                                    ? dealCompetitors("title")
                                    : group.entity === "contact" && field === "photo"
                                      ? recordImage("photo")
                                      : group.entity === "company" && field === "logo"
                                        ? recordImage("logo")
                                        : fieldName(names, field)}
                    </span>
                    <select
                      className="h-8 rounded-md border border-control bg-surface px-1.5 text-13"
                      value={ruleOf(group.entity, field)}
                      disabled={disabled}
                      onChange={(e) => setRule(group.entity, field, e.target.value as FieldRule["access"])}
                      aria-label={
                        group.entity === "activity"
                          ? t(field === "participants" ? "activityParticipantsField" : "activityOutcomeField")
                          : group.entity === "quotation" && field === "internal_notes"
                            ? t("quotationInternalNoteField")
                            : group.entity === "quotation" && field === "pricing"
                              ? t("quotationPricingField")
                              : group.entity === "lead" && field === "temperature"
                                ? temperature("title")
                                : group.entity === "lead" && field === "branch_id"
                                  ? leadBranch("title")
                                  : group.entity === "lead" && field === "tags"
                                    ? directoryTags("title")
                                    : group.entity === "deal" && field === "competitors"
                                      ? dealCompetitors("title")
                                      : group.entity === "contact" && field === "photo"
                                        ? recordImage("photo")
                                        : group.entity === "company" && field === "logo"
                                          ? recordImage("logo")
                                          : `${entityName(names, group.entity)}: ${fieldName(names, field)}`
                      }
                    >
                      <option value="edit">{t("fieldEdit")}</option>
                      <option value="read">{t("fieldRead")}</option>
                      <option value="hidden">{t("fieldHidden")}</option>
                    </select>
                  </label>
                ))}
                {group.entity === "quotation" ? (
                  <>
                    <p className="w-full text-xs text-muted">{t("quotationPricingHelp")}</p>
                    <p className="w-full text-xs text-muted">{t("quotationInternalNoteHelp")}</p>
                  </>
                ) : null}
              </div>
            </div>
          ))}
        </div>
      </Card>

      {initial.isSuperuser ? null : (
        <RoleConflicts
          conflicts={conflicts}
          labels={conflictLabels}
          onFix={
            disabled
              ? undefined
              : (fix) =>
                  fix.type === "grant"
                    ? setGrants((current) => ({ ...current, [fix.key]: fix.scope }))
                    : setRule(fix.entity, fix.field, "edit")
          }
        />
      )}

      {!disabled ? (
        <div className="sticky bottom-0 z-20 -mx-(--page-gutter) flex justify-between gap-2 border-t border-border bg-surface px-(--page-gutter) py-3">
          {roleId && !initial.isSystem ? (
            <Button
              variant="danger-outline"
              onClick={() =>
                window.confirm(`${tc("areYouSure")} ${tc("cannotUndo")}`) &&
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
