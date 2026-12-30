"use client";

import { Archive, ArchiveRestore, ArrowDown, ArrowUp, Pencil, Plus, Trash2, Upload } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useRef, useState } from "react";
import { Badge, toneOf } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Checkbox, Switch } from "@/components/ui/controls";
import { FormField } from "@/components/ui/form-field";
import { Input, Textarea } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { ConfirmDialog, Modal } from "@/components/ui/overlay";
import { StageAccessControl } from "@/features/deals/stage-access-control";
import type { StageAccess } from "@/features/deals/stage-access-model";
import { useAction } from "@/hooks/use-action";
import { PIPELINE_TEMPLATES, STAGE_COLORS } from "./pipeline-model";
import {
  addLeadSource,
  addLeadStatus,
  createPipeline,
  createTag,
  decideSupportAccess,
  deleteStage,
  deleteTag,
  renameLeadConfig,
  renamePipeline,
  reorderStages,
  revokeSupportAccess,
  saveOrganizationSettings,
  saveStage,
  setDefaultPipeline,
  setModuleActive,
  setPipelineArchived,
  toggleCustomField,
  toggleLeadConfig,
  uploadLogo,
} from "./actions";

const COLORS = ["slate", "blue", "indigo", "violet", "green", "amber", "red"];

export function OrganizationSettingsForm({
  initial,
  disabled,
  timezone,
  businessDays,
  part,
}: {
  initial: Record<string, string | number | boolean>;
  disabled: boolean;
  timezone: string;
  businessDays: number[];
  /** Which settings this form shows. The others keep their saved values. */
  part: "hours" | "quotations";
}) {
  const t = useTranslations("settings");
  const tw = useTranslations("workspaceBusinessHours");
  const tc = useTranslations("common");
  const [scheduleError, setScheduleError] = useState<"needDay" | "invalidHours" | null>(null);
  const [selectedDays, setSelectedDays] = useState<number[]>(businessDays);
  const { run, pending } = useAction();
  const locale = useLocale();
  const months = Array.from({ length: 12 }, (_, i) => ({
    value: String(i + 1),
    label: new Intl.DateTimeFormat(locale, { month: "long" }).format(new Date(2024, i, 1)),
  }));
  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        const days = [...selectedDays].sort((a, b) => a - b);
        const hours = part === "hours";
        const start = String(hours ? (f.get("business_start") ?? "") : initial.business_start);
        const end = String(hours ? (f.get("business_end") ?? "") : initial.business_end);
        const kept = (name: string) => (f.has(name) ? f.get(name) : initial[name]);
        if (!days.length) {
          setScheduleError("needDay");
          return;
        }
        if (!start || !end || end <= start) {
          setScheduleError("invalidHours");
          return;
        }
        setScheduleError(null);
        void run(() =>
          saveOrganizationSettings({
            fiscal_year_start_month: kept("fiscal_year_start_month"),
            // Dates are chosen in their own card now; this only keeps the stored value.
            date_format: initial.date_format,
            vat_enabled: hours ? initial.vat_enabled : f.get("vat_enabled") === "on",
            default_rate: kept("default_rate"),
            tax_label: kept("tax_label"),
            approval_required: hours ? initial.approval_required : f.get("approval_required") === "on",
            validity_days: kept("validity_days"),
            prefix: kept("prefix"),
            default_terms: kept("default_terms"),
            business_start: start,
            business_end: end,
            business_days: days,
          }),
        );
      }}
    >
      {part === "hours" ? (
        <>
          <Card>
            <CardHeader title={t("localization")} />
            <CardBody className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <FormField label={t("fiscalYearStart")}>
                <Select
                  name="fiscal_year_start_month"
                  defaultValue={String(initial.fiscal_year_start_month)}
                  options={months}
                  disabled={disabled}
                />
              </FormField>
            </CardBody>
          </Card>
          <Card>
            <CardHeader title={t("businessHours")} description={tw("description", { timezone })} />
            <CardBody className="space-y-4">
              <fieldset>
                <legend className="mb-2 text-sm font-medium">{tw("workingDays")}</legend>
                <div className="grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-4 lg:grid-cols-7">
                  {(["mon", "tue", "wed", "thu", "fri", "sat", "sun"] as const).map((key, day) => (
                    <Checkbox
                      key={key}
                      name="business_days"
                      value={String(day)}
                      checked={selectedDays.includes(day)}
                      onCheckedChange={(checked) =>
                        setSelectedDays((current) =>
                          checked === true ? [...new Set([...current, day])] : current.filter((value) => value !== day),
                        )
                      }
                      label={tw(key)}
                      disabled={disabled}
                    />
                  ))}
                </div>
              </fieldset>
              <div className="grid gap-4 sm:grid-cols-2">
                <FormField label={tw("opening")} required>
                  <Input
                    type="time"
                    name="business_start"
                    defaultValue={String(initial.business_start)}
                    disabled={disabled}
                  />
                </FormField>
                <FormField label={tw("closing")} required>
                  <Input
                    type="time"
                    name="business_end"
                    defaultValue={String(initial.business_end)}
                    disabled={disabled}
                  />
                </FormField>
              </div>
              {scheduleError ? (
                <p role="alert" className="text-sm text-danger">
                  {tw(scheduleError)}
                </p>
              ) : null}
            </CardBody>
          </Card>
        </>
      ) : (
        <>
          <Card>
            <CardHeader title={t("taxSettings")} />
            <CardBody className="grid gap-4 sm:grid-cols-3">
              <div className="sm:col-span-3">
                <Checkbox
                  name="vat_enabled"
                  defaultChecked={Boolean(initial.vat_enabled)}
                  label={t("vatEnabled")}
                  disabled={disabled}
                />
              </div>
              <FormField label={t("defaultVatRate")}>
                <Input
                  type="number"
                  step="0.01"
                  min="0"
                  max="100"
                  name="default_rate"
                  defaultValue={String(initial.default_rate)}
                  disabled={disabled}
                />
              </FormField>
              <FormField label={t("taxLabel")}>
                <Input name="tax_label" defaultValue={String(initial.tax_label)} disabled={disabled} />
              </FormField>
            </CardBody>
          </Card>
          <Card>
            <CardHeader title={t("quotationSettings")} />
            <CardBody className="grid gap-4 sm:grid-cols-3">
              <div className="sm:col-span-3">
                <Checkbox
                  name="approval_required"
                  defaultChecked={Boolean(initial.approval_required)}
                  label={t("approvalRequired")}
                  disabled={disabled}
                />
              </div>
              <FormField label={t("validityDays")}>
                <Input
                  type="number"
                  min="1"
                  max="365"
                  name="validity_days"
                  defaultValue={String(initial.validity_days)}
                  disabled={disabled}
                />
              </FormField>
              <FormField label={t("quotePrefix")}>
                <Input name="prefix" defaultValue={String(initial.prefix)} disabled={disabled} />
              </FormField>
              <FormField label={t("defaultTerms")} className="sm:col-span-3">
                <Textarea
                  name="default_terms"
                  rows={4}
                  defaultValue={String(initial.default_terms ?? "")}
                  disabled={disabled}
                />
              </FormField>
            </CardBody>
          </Card>
        </>
      )}
      {!disabled ? (
        <div className="flex justify-end">
          <Button type="submit" loading={pending}>
            {tc("saveChanges")}
          </Button>
        </div>
      ) : null}
    </form>
  );
}

export function LogoUploader({ logoUrl, disabled }: { logoUrl: string | null; disabled: boolean }) {
  const t = useTranslations("settings");
  const tc = useTranslations("common");
  const ref = useRef<HTMLInputElement>(null);
  const { run, pending } = useAction();
  return (
    <div className="flex items-center gap-4">
      <div className="flex size-16 items-center justify-center overflow-hidden rounded-xl border border-border bg-surface-muted">
        {logoUrl ? (
          // Short-lived signed Storage URL: next/image optimisation would cache an expiring URL.
          // eslint-disable-next-line @next/next/no-img-element
          <img src={logoUrl} alt={t("logo")} className="size-full object-contain" />
        ) : (
          <span className="text-xs text-muted">{t("logo")}</span>
        )}
      </div>
      {!disabled ? (
        <>
          <input
            ref={ref}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            className="sr-only"
            aria-label={t("logo")}
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (!file) return;
              const form = new FormData();
              form.set("file", file);
              void run(() => uploadLogo(form));
            }}
          />
          <Button variant="outline" size="sm" loading={pending} onClick={() => ref.current?.click()}>
            <Upload />
            {tc("upload")}
          </Button>
        </>
      ) : null}
    </div>
  );
}

export function ModuleToggle({
  moduleKey,
  label,
  active,
  entitled,
  disabled,
}: {
  moduleKey: string;
  label?: string;
  active: boolean;
  entitled: boolean;
  disabled: boolean;
}) {
  const { run, pending } = useAction();
  return (
    <Switch
      checked={active}
      disabled={!entitled || disabled || pending}
      onCheckedChange={(v) => void run(() => setModuleActive(moduleKey, v))}
      aria-label={label ?? moduleKey}
    />
  );
}

type StageRow = {
  id: string;
  name: string;
  kind: string;
  probability: number;
  color: string;
  required_fields: string[];
};
type PipelineRow = {
  id: string;
  name: string;
  is_default: boolean;
  archived_at?: string | null;
  stages: StageRow[];
};

function PipelineActions({ pipeline }: { pipeline: PipelineRow }) {
  const t = useTranslations("pipelines");
  const tc = useTranslations("common");
  const { run, pending } = useAction();
  const [renaming, setRenaming] = useState(false);
  const formId = "rename-pipeline-" + pipeline.id;
  if (pipeline.archived_at)
    return (
      <Button
        size="xs"
        variant="outline"
        loading={pending}
        onClick={() => void run(() => setPipelineArchived(pipeline.id, false), { successMessage: t("restored") })}
      >
        <ArchiveRestore />
        {t("restore")}
      </Button>
    );
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Modal
        open={renaming}
        onOpenChange={setRenaming}
        title={t("rename")}
        trigger={
          <Button size="xs" variant="outline">
            <Pencil />
            {t("rename")}
          </Button>
        }
        footer={
          <>
            <Button variant="outline" onClick={() => setRenaming(false)}>
              {tc("cancel")}
            </Button>
            <Button type="submit" form={formId} loading={pending}>
              {tc("save")}
            </Button>
          </>
        }
      >
        <form
          id={formId}
          onSubmit={(e) => {
            e.preventDefault();
            const name = String(new FormData(e.currentTarget).get("name"));
            void run(() => renamePipeline(pipeline.id, name), { onSuccess: () => setRenaming(false) });
          }}
        >
          <FormField label={tc("name")} required>
            <Input name="name" defaultValue={pipeline.name} maxLength={80} required />
          </FormField>
        </form>
      </Modal>
      {pipeline.is_default ? (
        <Badge tone="indigo">{t("default")}</Badge>
      ) : (
        <>
          <Button size="xs" variant="outline" onClick={() => void run(() => setDefaultPipeline(pipeline.id))}>
            {t("makeDefault")}
          </Button>
          <ConfirmDialog
            title={t("archiveTitle", { name: pipeline.name })}
            body={t("archiveBody")}
            confirmLabel={t("archive")}
            cancelLabel={tc("cancel")}
            trigger={
              <Button size="xs" variant="outline">
                <Archive />
                {t("archive")}
              </Button>
            }
            onConfirm={() =>
              run(() => setPipelineArchived(pipeline.id, true), { successMessage: t("archivedMessage") })
            }
          />
        </>
      )}
    </div>
  );
}

export function PipelineEditor({
  pipelines,
  canManage,
  access,
}: {
  pipelines: PipelineRow[];
  canManage: boolean;
  access?: StageAccess | null;
}) {
  const t = useTranslations("pipelines");
  const contactRule = useTranslations("pipelineStageContact");
  const tc = useTranslations("common");
  const td = useTranslations("deals");
  const { run, pending } = useAction();
  const colors = useTranslations("stageColors");
  const [newName, setNewName] = useState("");
  const [template, setTemplate] = useState<string>("general");
  const archived = pipelines.filter((p) => p.archived_at);
  return (
    <div className="space-y-4">
      {pipelines
        .filter((p) => !p.archived_at)
        .map((p) => {
          const open = p.stages.filter((s) => s.kind === "open");
          const closed = p.stages.filter((s) => s.kind !== "open");
          return (
            <Card key={p.id}>
              <CardHeader
                title={p.name}
                actions={
                  canManage ? (
                    <PipelineActions pipeline={p} />
                  ) : p.is_default ? (
                    <Badge tone="indigo">{t("default")}</Badge>
                  ) : undefined
                }
              />
              <ul className="divide-y divide-border">
                {[...open, ...closed].map((s) => {
                  const idx = open.findIndex((o) => o.id === s.id);
                  return (
                    <li key={s.id}>
                      <form
                        className="grid items-center gap-2 px-5 py-2.5 sm:grid-cols-[auto_1fr_120px_90px_1fr_auto]"
                        onSubmit={(e) => {
                          e.preventDefault();
                          const f = new FormData(e.currentTarget);
                          void run(() =>
                            saveStage(
                              p.id,
                              {
                                name: f.get("name"),
                                kind: s.kind,
                                probability: f.get("probability"),
                                ...(s.kind === "open" ? { color: f.get("color") ?? undefined } : {}),
                                required_fields: f.getAll("required_fields"),
                              },
                              s.id,
                            ),
                          );
                        }}
                      >
                        <span className="flex gap-0.5">
                          {s.kind === "open" && canManage ? (
                            <>
                              <Button
                                type="button"
                                size="icon-sm"
                                variant="ghost"
                                disabled={idx === 0}
                                aria-label={t("moveUp", { name: s.name })}
                                onClick={() => {
                                  const ids = open.map((o) => o.id);
                                  [ids[idx - 1], ids[idx]] = [ids[idx]!, ids[idx - 1]!];
                                  void run(() => reorderStages(ids));
                                }}
                              >
                                <ArrowUp />
                              </Button>
                              <Button
                                type="button"
                                size="icon-sm"
                                variant="ghost"
                                disabled={idx === open.length - 1}
                                aria-label={t("moveDown", { name: s.name })}
                                onClick={() => {
                                  const ids = open.map((o) => o.id);
                                  [ids[idx + 1], ids[idx]] = [ids[idx]!, ids[idx + 1]!];
                                  void run(() => reorderStages(ids));
                                }}
                              >
                                <ArrowDown />
                              </Button>
                            </>
                          ) : (
                            <span className="w-16" />
                          )}
                        </span>
                        <Input name="name" defaultValue={s.name} disabled={!canManage} aria-label={tc("name")} />
                        <span className="flex flex-col items-start gap-1">
                          <Badge tone={s.kind === "won" ? "green" : s.kind === "lost" ? "red" : toneOf(s.color)}>
                            {s.kind === "open" ? t("kindOpen") : s.kind === "won" ? t("kindWon") : t("kindLost")}
                          </Badge>
                          {s.kind === "open" ? (
                            <Select
                              name="color"
                              defaultValue={s.color}
                              disabled={!canManage}
                              options={STAGE_COLORS.map((c) => ({ value: c, label: colors(c) }))}
                              aria-label={t("stageColor", { name: s.name })}
                            />
                          ) : null}
                        </span>
                        <Input
                          name="probability"
                          type="number"
                          min="0"
                          max="100"
                          defaultValue={s.probability}
                          disabled={!canManage}
                          aria-label={td("probability")}
                        />
                        <div className="flex flex-wrap gap-2 text-xs" aria-label={t("requiredFields")}>
                          <p className="w-full text-muted">{t("expectedCloseDateEntry")}</p>
                          {s.required_fields.includes("contact_id") ? (
                            <p className="w-full text-muted">{contactRule("help")}</p>
                          ) : null}
                          {(["value", "expected_close_date", "contact_id", "company_id"] as const).map((f) => (
                            <label key={f} className="flex items-center gap-1">
                              <input
                                type="checkbox"
                                name="required_fields"
                                value={f}
                                defaultChecked={s.required_fields.includes(f)}
                                disabled={!canManage}
                              />
                              {t(`stageRequirementLabels.${f}`)}
                            </label>
                          ))}
                        </div>
                        {canManage ? (
                          <span className="flex gap-1">
                            <Button type="submit" size="xs" variant="outline" loading={pending}>
                              {tc("save")}
                            </Button>
                            {access?.roles && access.limits ? (
                              <StageAccessControl
                                stage={{ id: s.id, name: s.name }}
                                roles={access.roles}
                                allowed={access.limits[s.id]}
                              />
                            ) : null}
                            {s.kind === "open" ? (
                              <Button
                                type="button"
                                size="icon-sm"
                                variant="ghost"
                                aria-label={tc("delete")}
                                onClick={() =>
                                  window.confirm(`${tc("areYouSure")} ${tc("cannotUndo")}`) &&
                                  void run(() => deleteStage(s.id))
                                }
                              >
                                <Trash2 />
                              </Button>
                            ) : null}
                          </span>
                        ) : null}
                      </form>
                    </li>
                  );
                })}
              </ul>
              {canManage ? (
                <form
                  className="flex gap-2 border-t border-border p-4"
                  onSubmit={(e) => {
                    e.preventDefault();
                    const form = e.currentTarget;
                    const name = new FormData(form).get("stage");
                    void run(() => saveStage(p.id, { name, kind: "open", probability: 50 }), {
                      onSuccess: () => form.reset(),
                    });
                  }}
                >
                  <Input name="stage" placeholder={t("addStage")} aria-label={t("addStage")} required />
                  <Button type="submit" variant="outline">
                    <Plus />
                    {t("addStage")}
                  </Button>
                </form>
              ) : null}
            </Card>
          );
        })}
      {archived.length ? (
        <Card>
          <CardHeader title={t("archivedTitle")} description={t("archivedHint")} />
          <ul className="divide-y divide-border">
            {archived.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 px-5 py-3 text-sm">
                <span className="font-medium break-words">{p.name}</span>
                {canManage ? <PipelineActions pipeline={p} /> : null}
              </li>
            ))}
          </ul>
        </Card>
      ) : null}
      {canManage ? (
        <form
          className="grid gap-2 sm:grid-cols-[1fr_200px_auto]"
          onSubmit={(e) => {
            e.preventDefault();
            void run(() => createPipeline(newName, template), { onSuccess: () => setNewName("") });
          }}
        >
          <Input
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder={t("new")}
            aria-label={t("new")}
          />
          <Select
            value={template}
            onChange={(e) => setTemplate(e.target.value)}
            options={PIPELINE_TEMPLATES.map((key) => ({ value: key, label: t(`templates.${key}`) }))}
            aria-label={t("template")}
          />
          <Button type="submit" disabled={!newName.trim()}>
            <Plus />
            {t("new")}
          </Button>
        </form>
      ) : null}
    </div>
  );
}

export function LeadConfigEditor({
  statuses,
  sources,
  canManage,
}: {
  statuses: {
    id: string;
    name: string;
    name_ar: string | null;
    category: string;
    color: string;
    is_system: boolean;
    is_active: boolean;
  }[];
  sources: { id: string; name: string; name_ar: string | null; is_active: boolean }[];
  canManage: boolean;
}) {
  const t = useTranslations("settings");
  const tl = useTranslations("leads");
  const tc = useTranslations("common");
  const colors = useTranslations("stageColors");
  const { run, pending } = useAction();
  const row = (
    table: "lead_statuses" | "lead_sources",
    item: {
      id: string;
      name: string;
      name_ar: string | null;
      is_active: boolean;
      is_system?: boolean;
      color?: string;
      category?: string;
    },
  ) => (
    <li key={item.id}>
      <form
        className="grid items-center gap-2 px-5 py-2 sm:grid-cols-[1fr_1fr_auto_auto_auto]"
        onSubmit={(e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          void run(() => renameLeadConfig(table, item.id, String(f.get("name")), String(f.get("name_ar") ?? "")));
        }}
      >
        <Input name="name" defaultValue={item.name} disabled={!canManage} aria-label={tc("name")} />
        <Input name="name_ar" defaultValue={item.name_ar ?? ""} disabled={!canManage} dir="rtl" aria-label="العربية" />
        {item.color ? (
          <Badge tone={toneOf(item.color)}>
            {t.has(`category.${item.category}`) ? t(`category.${item.category}` as "category.open") : item.category}
          </Badge>
        ) : (
          <span />
        )}
        <Switch
          checked={item.is_active}
          disabled={!canManage || (table === "lead_statuses" && item.is_system)}
          onCheckedChange={(v) => void run(() => toggleLeadConfig(table, item.id, v))}
          aria-label={tc("active")}
        />
        {canManage ? (
          <Button type="submit" size="xs" variant="outline" loading={pending}>
            {tc("save")}
          </Button>
        ) : null}
      </form>
    </li>
  );
  return (
    <div className="grid gap-4 xl:grid-cols-2">
      <Card>
        <CardHeader title={tl("status")} />
        <ul className="divide-y divide-border">{statuses.map((s) => row("lead_statuses", s))}</ul>
        {canManage ? (
          <form
            className="grid gap-2 border-t border-border p-4 sm:grid-cols-[1fr_130px_110px_auto]"
            onSubmit={(e) => {
              e.preventDefault();
              const form = e.currentTarget;
              const f = new FormData(form);
              void run(
                () => addLeadStatus({ name: f.get("name"), category: f.get("category"), color: f.get("color") }),
                { onSuccess: () => form.reset() },
              );
            }}
          >
            <Input name="name" placeholder={tl("status")} required aria-label={tl("status")} />
            <Select
              name="category"
              options={(["open", "qualified", "unqualified"] as const).map((c) => ({
                value: c,
                label: t(`category.${c}`),
              }))}
              aria-label={tc("type")}
            />
            <Select
              name="color"
              options={COLORS.map((c) => ({ value: c, label: colors(c as "slate") }))}
              aria-label={t("color")}
            />
            <Button type="submit" variant="outline">
              <Plus />
              {tc("add")}
            </Button>
          </form>
        ) : null}
        <p className="px-5 pb-4 text-xs text-muted">{t("leadConfig")}</p>
      </Card>
      <Card>
        <CardHeader title={tl("source")} />
        <ul className="divide-y divide-border">{sources.map((s) => row("lead_sources", s))}</ul>
        {canManage ? (
          <form
            className="flex gap-2 border-t border-border p-4"
            onSubmit={(e) => {
              e.preventDefault();
              const form = e.currentTarget;
              void run(() => addLeadSource(String(new FormData(form).get("name"))), { onSuccess: () => form.reset() });
            }}
          >
            <Input name="name" placeholder={tl("source")} required aria-label={tl("source")} />
            <Button type="submit" variant="outline">
              <Plus />
              {tc("add")}
            </Button>
          </form>
        ) : null}
      </Card>
    </div>
  );
}

export function CustomFieldToggle({
  id,
  name,
  active,
  disabled,
}: {
  id: string;
  name: string;
  active: boolean;
  disabled: boolean;
}) {
  const tc = useTranslations("common");
  const { run, pending } = useAction();
  return (
    <Switch
      checked={active}
      disabled={disabled || pending}
      onCheckedChange={(v) => void run(() => toggleCustomField(id, v))}
      aria-label={`${tc("active")}: ${name}`}
    />
  );
}

export function TagsEditor({
  tags,
  canManage,
}: {
  tags: { id: string; name: string; color: string }[];
  canManage: boolean;
}) {
  const tc = useTranslations("common");
  const confirmText = useTranslations("confirmActions");
  const ts = useTranslations("settings");
  const colors = useTranslations("stageColors");
  const { run } = useAction();
  return (
    <CardBody className="space-y-3">
      <div className="flex flex-wrap gap-2">
        {tags.map((tag) => (
          <Badge key={tag.id} tone={toneOf(tag.color)}>
            {tag.name}
            {canManage ? (
              <ConfirmDialog
                destructive
                title={confirmText("tag.title", { name: tag.name })}
                body={confirmText("tag.body")}
                confirmLabel={tc("delete")}
                cancelLabel={tc("cancel")}
                trigger={
                  <button
                    type="button"
                    aria-label={`${tc("delete")} ${tag.name}`}
                    className="ms-1 opacity-60 hover:opacity-100"
                  >
                    ×
                  </button>
                }
                onConfirm={() => run(() => deleteTag(tag.id))}
              />
            ) : null}
          </Badge>
        ))}
      </div>
      {canManage ? (
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            const form = e.currentTarget;
            const f = new FormData(form);
            void run(() => createTag(String(f.get("name")), String(f.get("color"))), { onSuccess: () => form.reset() });
          }}
        >
          <Input name="name" placeholder={tc("tags")} required aria-label={tc("tags")} />
          <Select
            name="color"
            className="w-32"
            options={COLORS.map((c) => ({ value: c, label: colors(c as "slate") }))}
            aria-label={ts("color")}
          />
          <Button type="submit" variant="outline">
            <Plus />
            {tc("add")}
          </Button>
        </form>
      ) : null}
    </CardBody>
  );
}

export function SupportGrantActions({ id, status }: { id: string; status: string }) {
  const t = useTranslations("settings");
  const confirmText = useTranslations("confirmActions");
  const tc = useTranslations("common");
  const { run, pending } = useAction();
  if (status === "pending")
    return (
      <span className="flex gap-2">
        <Button size="xs" loading={pending} onClick={() => void run(() => decideSupportAccess(id, true))}>
          {t("approve")}
        </Button>
        <Button
          size="xs"
          variant="outline"
          loading={pending}
          onClick={() => void run(() => decideSupportAccess(id, false))}
        >
          {t("deny")}
        </Button>
      </span>
    );
  if (status === "approved")
    return (
      <ConfirmDialog
        destructive
        title={confirmText("supportAccess.title")}
        body={confirmText("supportAccess.body")}
        confirmLabel={t("revoke")}
        cancelLabel={tc("cancel")}
        trigger={
          <Button size="xs" variant="danger-outline" loading={pending}>
            {t("revoke")}
          </Button>
        }
        onConfirm={() => run(() => revokeSupportAccess(id))}
      />
    );
  return null;
}
