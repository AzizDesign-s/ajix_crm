"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { ChevronDown } from "lucide-react";
import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import {
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  useTransition,
  type ReactNode,
  type FormEvent,
} from "react";
import { Controller, useForm, useWatch, type FieldValues, type Resolver } from "react-hook-form";
import { toast } from "sonner";
import type { ZodType } from "zod";
import { Button } from "@/components/ui/button";
import { OptimusCreateFrame, OptimusCreateSection } from "@/components/platform/optimus-create-form";
import createStyles from "@/components/platform/optimus-create-form.module.css";
import { Checkbox, MultiSelect } from "@/components/ui/controls";
import { FormField } from "@/components/ui/form-field";
import { ConfirmDialog } from "@/components/ui/overlay";
import { Alert } from "@/components/ui/feedback";
import { fieldMaxLength } from "./field-max-length";
import { decodeDraft, encodeDraft, readDraft, writeDraft } from "./record-draft";
import { recordFormOutcome } from "./record-form-outcome";
import { UnsavedNavigationGuard } from "./unsaved-navigation-guard";
import { LeadMatches } from "@/features/leads/lead-matches";
import { fieldState } from "@/features/customization/record-layout-model";
import { CurrencyInput, DateInput, DateTimeInput, Input, PhoneInput, Textarea } from "@/components/ui/input";
import { Select, type Option } from "@/components/ui/select";
import { SEARCHABLE_FROM, SearchableSelect } from "@/components/ui/searchable-select";
import { useActionMessage } from "@/hooks/use-action-message";
import { useSaveFailure } from "@/hooks/use-save-failure";
import { useLocalePath } from "@/hooks/use-locale-path";
import type { ActionResult } from "@/lib/errors";
import { cn } from "@/lib/utils";
import {
  campaignSchema,
  companySchema,
  contactSchema,
  customFieldSchema,
  dealSchema,
  emailTemplateSchema,
  leadSchema,
  organizationProfileSchema,
  productSchema,
  teamSchema,
  webFormSchema,
  profileSchema,
  supportTicketSchema,
  packageSchema,
  announcementSchema,
  platformInviteSchema,
  supportAccessRequestSchema,
  paymentSchema,
} from "@/lib/validation/schemas";

const SCHEMAS: Record<string, ZodType> = {
  lead: leadSchema,
  contact: contactSchema,
  company: companySchema,
  deal: dealSchema,
  product: productSchema,
  organization: organizationProfileSchema,
  team: teamSchema,
  customField: customFieldSchema,
  emailTemplate: emailTemplateSchema,
  webForm: webFormSchema,
  campaign: campaignSchema,
  profile: profileSchema,
  supportTicket: supportTicketSchema,
  package: packageSchema,
  announcement: announcementSchema,
  platformInvite: platformInviteSchema,
  supportAccessRequest: supportAccessRequestSchema,
  payment: paymentSchema,
};

export type FieldSpec = {
  name: string;
  label: string;
  type?:
    | "text"
    | "email"
    | "tel"
    | "url"
    | "number"
    | "currency"
    | "textarea"
    | "select"
    | "multiselect"
    | "date"
    | "datetime"
    | "checkbox"
    | "hidden";
  options?: Option[];
  placeholder?: string;
  hint?: string;
  required?: boolean;
  span?: 1 | 2;
  readOnly?: boolean;
  currency?: string;
  min?: number;
  max?: number;
  step?: string;
  /** Show only when another field has one of these values. */
  showWhen?: { field: string; in: string[] };
  /** For dependent selects (e.g. stage depends on pipeline): options filtered by option.group === value of field. */
  dependsOn?: string;
  groupedOptions?: (Option & { group: string })[];
  /** Left out by the workspace layout. The value is still kept and sent, so saving never clears it. */
  concealed?: boolean;
  /** Workspace rules: shown only while one of these matches. */
  showRules?: { field: string; is: string[] }[];
  /** Workspace rules: required while any of these matches. */
  requireRules?: { field: string; is: string[] }[];
  /** Workspace limits: lowest and highest number, or shortest and longest text. */
  limits?: { min?: number; max?: number };
  /** Kept behind "More details" until asked for. A required field is always shown. */
  more?: boolean;
  /** Offers to use another field's value, such as a WhatsApp number that is also the phone. */
  sameAs?: { field: string; label: string };
};

export type FormSection = { title?: string; description?: string; fields: FieldSpec[] };

function toDateTimeLocal(value: unknown) {
  if (!value || typeof value !== "string") return "";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

type RevisedField = { name: string; before: unknown; after: unknown; kept: boolean };

const noSubscription = () => () => {};
const sameValue = (values: Record<string, unknown>, f: FieldSpec) =>
  Boolean(values[f.name]) && values[f.name] === values[f.sameAs!.field];

export function RecordForm({
  schema,
  sections,
  defaultValues,
  action,
  submitLabel,
  redirectTo,
  cancelHref,
  allowCreateAnother = false,
  allowContinue = false,
  draftKey,
  readOnly = false,
  matches = false,
  footer,
  platformLayout,
}: {
  schema: keyof typeof SCHEMAS;
  sections: FormSection[];
  defaultValues: Record<string, unknown>;
  action: (values: Record<string, unknown>) => Promise<ActionResult<{ id?: string } | undefined>>;
  submitLabel: string;
  /** Path to navigate to after success; ":id" is replaced with the returned id. */
  redirectTo?: string;
  cancelHref?: string;
  allowCreateAnother?: boolean;
  /** Offers saving without leaving the edit page. */
  allowContinue?: boolean;
  /** Keeps an unfinished new record in this browser tab. Include the workspace and user so drafts never mix. */
  draftKey?: string;
  readOnly?: boolean;
  /** Looks for the typed phone and email in existing leads and contacts. */
  matches?: boolean;
  footer?: ReactNode;
  platformLayout?: {
    title: string;
    description?: string;
    actions?: ReactNode;
    aside?: ReactNode;
    icon?: ReactNode;
    /** Shows the AJIX panel beside the form. Only for adding something new. */
    buddy?: boolean;
  };
}) {
  const t = useTranslations("common");
  const revision = useTranslations("workspaceRecordRevision");
  const router = useRouter();
  const localePath = useLocalePath();
  const readable = useActionMessage();
  const failed = useSaveFailure();
  const [pending, startTransition] = useTransition();
  const submitting = useRef(false);

  const normalized: Record<string, unknown> = {};
  for (const section of sections) {
    for (const f of section.fields) {
      const raw = f.name.startsWith("custom_fields.")
        ? (defaultValues.custom_fields as Record<string, unknown> | undefined)?.[f.name.slice(14)]
        : defaultValues[f.name];
      normalized[f.name] =
        f.type === "datetime" ? toDateTimeLocal(raw) : f.type === "checkbox" ? Boolean(raw) : (raw ?? "");
    }
  }

  const form = useForm<FieldValues>({
    resolver: zodResolver(SCHEMAS[schema] as never) as unknown as Resolver<FieldValues>,
    defaultValues: normalized,
    mode: "onBlur",
  });
  const { register, handleSubmit, control, formState, setError, reset } = form;
  const values = useWatch({ control });
  const [revised, setRevised] = useState<{
    base: Record<string, unknown>;
    from: unknown;
    changes: RevisedField[] | null;
  } | null>(null);
  const latest = JSON.stringify(normalized);
  // A refreshed page always hands over a new action, even when nothing shown here changed.
  const waitingFor = revised && !revised.changes && revised.from !== action ? revised.base : null;
  useEffect(() => {
    if (!waitingFor) return;
    const saved = JSON.parse(latest) as Record<string, unknown>;
    const changes = Object.keys(saved)
      .filter((name) => JSON.stringify(saved[name]) !== JSON.stringify(waitingFor[name]))
      .map((name) => ({
        name,
        before: waitingFor[name],
        after: saved[name],
        // Changed by both: this person's own text stays in the form.
        kept:
          JSON.stringify(form.getValues(name) ?? "") !== JSON.stringify(waitingFor[name] ?? "") &&
          JSON.stringify(form.getValues(name) ?? "") !== JSON.stringify(saved[name] ?? ""),
      }));
    const mine = Object.keys(saved).filter(
      (name) => JSON.stringify(form.getValues(name) ?? "") !== JSON.stringify(waitingFor[name] ?? ""),
    );
    const keep = mine.map((name) => [name, form.getValues(name)] as const);
    form.reset(saved);
    for (const [name, value] of keep) form.setValue(name, value, { shouldDirty: true });
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the refreshed record arrives as new props
    setRevised({ base: saved, from: null, changes });
  }, [form, latest, waitingFor]);
  const draftFields = sections
    .flatMap((s) => s.fields.filter((f) => f.type !== "hidden" && !f.readOnly && !f.concealed))
    .map((f) => f.name);
  const storedDraft = useSyncExternalStore(
    noSubscription,
    () => (draftKey ? readDraft(draftKey) : null),
    () => null,
  );
  const linkable = sections
    .flatMap((s) => s.fields)
    .filter((f) => f.sameAs && !f.readOnly && !f.concealed && !readOnly);
  const [linked, setLinked] = useState(
    () =>
      new Set(
        linkable
          .filter((f) => (allowCreateAnother && !normalized[f.name]) || sameValue(normalized, f))
          .map((f) => f.name),
      ),
  );
  const [moreOpen, setMoreOpen] = useState(false);
  const [draftClosed, setDraftClosed] = useState(false);
  const [openedAt] = useState(() => Date.now());
  const restorable =
    !draftClosed && !readOnly && !formState.isDirty ? decodeDraft(storedDraft, draftFields, openedAt) : null;
  const draftNames = draftFields.join("\n");
  useEffect(() => {
    if (!draftKey || !formState.isDirty) return;
    const timer = setTimeout(() => writeDraft(draftKey, encodeDraft(values, draftNames.split("\n"), Date.now())), 600);
    return () => clearTimeout(timer);
  }, [draftKey, draftNames, formState.isDirty, values]);
  const dropDraft = () => {
    if (draftKey) writeDraft(draftKey, null);
    setDraftClosed(true);
  };
  const restoreDraft = () => {
    const draft = new Map(restorable ?? []);
    for (const [name, value] of draft) form.setValue(name, value, { shouldDirty: true });
    // A number typed separately stays separate.
    setLinked((now) => new Set([...now].filter((name) => !draft.get(name))));
    setMoreOpen(true);
    setDraftClosed(true);
  };

  /** A problem in a field that is out of sight must be seen. */
  const revealErrors = (errors: object) => {
    const names = Object.keys(errors).flatMap((name) =>
      name === "custom_fields" ? sections.flatMap((s) => s.fields.map((f) => f.name)) : [name],
    );
    if (sections.some((s) => s.fields.some((f) => f.more && names.includes(f.name)))) setMoreOpen(true);
    setLinked((now) => new Set([...now].filter((name) => !names.includes(name))));
  };
  const submitRecord = (another: boolean, stay = false) =>
    handleSubmit((data) => {
      if (submitting.current) return;
      const payload: Record<string, unknown> = {};
      const custom: Record<string, unknown> = {};
      for (const [key, value] of Object.entries(data)) {
        if (key.startsWith("custom_fields.")) custom[key.slice(14)] = value;
        else if (key === "custom_fields" && value && typeof value === "object") Object.assign(custom, value);
        else payload[key] = value;
      }
      for (const section of sections)
        for (const f of section.fields)
          if (f.type === "datetime" && typeof payload[f.name] === "string" && payload[f.name])
            payload[f.name] = new Date(payload[f.name] as string).toISOString();
      for (const f of linkable) if (linked.has(f.name)) payload[f.name] = payload[f.sameAs!.field];
      if (Object.keys(custom).length) payload.custom_fields = custom;

      submitting.current = true;
      startTransition(async () => {
        try {
          const result = await action(payload);
          if (!result.ok) {
            if (result.fieldErrors) {
              revealErrors(result.fieldErrors);
              for (const [index, [field, message]] of Object.entries(result.fieldErrors).entries())
                setError(field, { message }, { shouldFocus: index === 0 });
            }
            toast.error(result.error, result.code === "record_changed" ? { duration: 10000 } : undefined);
            if (result.code === "record_changed") {
              // The refreshed page brings the saved values and lets the next save through.
              setRevised({ base: normalized, from: action, changes: null });
              router.refresh();
            }
            return;
          }
          setRevised(null);
          toast.success(result.message ?? t("saved"));
          const outcome = recordFormOutcome({ another, allowCreateAnother, redirectTo, id: result.data?.id, stay });
          dropDraft();
          if (outcome.kind === "reset") {
            reset(normalized);
            router.refresh();
            return;
          }
          // The typed values, not the parsed ones: blanks become undefined there and would count as unsaved.
          reset(form.getValues());
          if (outcome.kind === "navigate") router.push(localePath(outcome.href));
          else router.refresh();
        } catch {
          await failed();
        } finally {
          submitting.current = false;
        }
      });
    }, revealErrors);
  const onSubmit = (event: FormEvent<HTMLFormElement>) => submitRecord(false)(event);
  const createAnother = () => submitRecord(true)();

  const errorOf = (name: string) => {
    const parts = name.split(".");
    let node: unknown = formState.errors;
    for (const p of parts) node = (node as Record<string, unknown> | undefined)?.[p];
    const message = (node as { message?: string } | undefined)?.message;
    return message && readable(message);
  };

  const isPlaced = (f: FieldSpec) =>
    fieldState(f, values).shown && (!f.showWhen || f.showWhen.in.includes(String(values[f.showWhen.field] ?? "")));
  const isShown = (f: FieldSpec) => isPlaced(f) && (moreOpen || !f.more || fieldState(f, values).required);
  const waiting = moreOpen ? 0 : sections.flatMap((s) => s.fields).filter((f) => isPlaced(f) && !isShown(f)).length;
  const moreButton =
    waiting > 0 ? (
      <button
        type="button"
        aria-expanded={false}
        onClick={() => setMoreOpen(true)}
        className="flex min-h-12 w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-border-strong bg-surface px-4 text-sm font-medium text-primary hover:bg-surface-muted"
      >
        <ChevronDown className="size-4" aria-hidden />
        {t("moreDetails", { count: waiting })}
      </button>
    ) : null;
  const matchNote = matches ? (
    <LeadMatches email={String(values.email ?? "")} phone={String(values.phone ?? "")} />
  ) : null;
  const limitHint = ({ type, limits = {} }: FieldSpec) => {
    const text = type !== "number" && type !== "currency";
    const { min, max } = limits;
    if (min !== undefined && max !== undefined) return t(text ? "limitLengthBetween" : "limitBetween", { min, max });
    if (min !== undefined) return t(text ? "limitLengthMin" : "limitMin", { min });
    return max !== undefined ? t(text ? "limitLengthMax" : "limitMax", { max }) : null;
  };
  const renderField = (spec: FieldSpec) => {
    if (!isShown(spec)) return null;
    const f: FieldSpec = {
      ...spec,
      required: fieldState(spec, values).required,
      hint: [spec.hint, limitHint(spec)].filter(Boolean).join(" · ") || undefined,
    };
    if (f.type === "hidden") return <input key={f.name} type="hidden" {...register(f.name)} />;
    const link = linkable.some((other) => other.name === f.name) ? f.sameAs : undefined;
    if (link && linked.has(f.name))
      return (
        <div key={f.name} className="flex items-end pb-2">
          <Checkbox label={link.label} checked onCheckedChange={() => toggleLink(f)} />
        </div>
      );
    const disabled = readOnly || f.readOnly;
    const common = { disabled, placeholder: f.placeholder };
    let input: ReactNode;
    let counter: number | null = null;
    switch (f.type) {
      case "textarea":
        input = <Textarea {...register(f.name)} {...common} />;
        counter = disabled ? null : fieldMaxLength(SCHEMAS[schema]!, f.name);
        break;
      case "select": {
        const options = f.dependsOn
          ? (f.groupedOptions ?? []).filter((o) => o.group === String(values[f.dependsOn!] ?? ""))
          : (f.options ?? []);
        if (options.length >= SEARCHABLE_FROM)
          return (
            <Controller
              key={f.name}
              name={f.name}
              control={control}
              render={({ field }) => (
                <FormField
                  label={f.label}
                  hint={f.hint}
                  error={errorOf(f.name)}
                  required={f.required}
                  optionalLabel={!f.required && !disabled ? t("optional") : undefined}
                  className={cn(f.span === 2 && "sm:col-span-2", platformLayout && createStyles.fieldBody)}
                >
                  <SearchableSelect
                    label={f.label}
                    options={options}
                    value={String(field.value ?? "")}
                    clearable={!f.required}
                    onChange={field.onChange}
                    onBlur={field.onBlur}
                    triggerRef={field.ref}
                    disabled={disabled}
                  />
                </FormField>
              )}
            />
          );
        input = (
          <Select
            options={options}
            placeholder={f.required ? undefined : "—"}
            {...register(f.name)}
            disabled={disabled}
          />
        );
        if (f.required && options.length && !values[f.name]) {
          input = <Select options={options} placeholder="" {...register(f.name)} disabled={disabled} />;
        }
        break;
      }
      case "multiselect":
        return (
          <Controller
            key={f.name}
            name={f.name}
            control={control}
            render={({ field }) => {
              const options = f.options ?? [];
              const raw = Array.isArray(field.value)
                ? field.value
                : typeof field.value === "string"
                  ? [field.value]
                  : [];
              const selected = raw.filter(
                (v): v is string => typeof v === "string" && options.some((o) => o.value === v),
              );
              return (
                <FormField
                  label={f.label}
                  hint={f.hint}
                  error={errorOf(f.name)}
                  required={f.required}
                  optionalLabel={!f.required && !disabled ? t("optional") : undefined}
                  className={cn(f.span === 2 && "sm:col-span-2", platformLayout && createStyles.fieldBody)}
                >
                  <MultiSelect
                    label={f.label}
                    placeholder={f.placeholder ?? "—"}
                    value={selected}
                    options={options}
                    onChange={field.onChange}
                    onBlur={field.onBlur}
                    triggerRef={field.ref}
                    disabled={disabled}
                  />
                </FormField>
              );
            }}
          />
        );
      case "currency":
        input = (
          <CurrencyInput currency={f.currency ?? String(values.currency ?? "AED")} {...register(f.name)} {...common} />
        );
        break;
      case "number":
        input = (
          <Input
            type="number"
            inputMode="decimal"
            min={f.min}
            max={f.max}
            step={f.step ?? "any"}
            {...register(f.name)}
            {...common}
          />
        );
        break;
      case "date":
        input = <DateInput {...register(f.name)} {...common} />;
        break;
      case "datetime":
        input = <DateTimeInput {...register(f.name)} {...common} />;
        break;
      case "tel":
        input = <PhoneInput {...register(f.name)} {...common} />;
        break;
      case "checkbox":
        return (
          <div key={f.name} className={cn(f.span === 2 && "sm:col-span-2")}>
            <Controller
              name={f.name}
              control={control}
              render={({ field }) => (
                <Checkbox
                  label={f.label}
                  description={f.hint}
                  checked={Boolean(field.value)}
                  onCheckedChange={(v) => field.onChange(Boolean(v))}
                  disabled={disabled}
                />
              )}
            />
          </div>
        );
      default:
        input = (
          <Input
            type={f.type === "email" ? "email" : f.type === "url" ? "url" : "text"}
            dir={f.type === "email" || f.type === "url" ? "ltr" : undefined}
            {...register(f.name)}
            {...common}
          />
        );
    }
    const field = (
      <FormField
        key={f.name}
        label={f.label}
        hint={
          counter === null ? (
            f.hint
          ) : (
            <>
              {f.hint ? <span className="me-2">{f.hint}</span> : null}
              <span className="tabular">
                {t("characterCount", { used: String(values[f.name] ?? "").length, limit: counter })}
              </span>
            </>
          )
        }
        error={errorOf(f.name)}
        required={f.required}
        optionalLabel={!f.required && !disabled ? t("optional") : undefined}
        className={cn(f.span === 2 && "sm:col-span-2", platformLayout && createStyles.fieldBody)}
      >
        {input as never}
      </FormField>
    );
    if (!link) return field;
    return (
      <div key={f.name} className="space-y-2">
        {field}
        <Checkbox label={link.label} checked={false} onCheckedChange={() => toggleLink(f)} />
      </div>
    );
  };

  const toggleLink = (f: FieldSpec) => {
    form.setValue(f.name, "", { shouldDirty: true });
    form.clearErrors(f.name);
    setLinked((now) => {
      const next = new Set(now);
      if (!next.delete(f.name)) next.add(f.name);
      return next;
    });
  };

  const cancelAction = (size: "md" | "lg" = "md") => {
    if (!cancelHref) return null;
    const leave = () => {
      dropDraft();
      reset(normalized);
      router.push(localePath(cancelHref));
    };
    if (!formState.isDirty)
      return (
        <Button type="button" variant="outline" size={size} disabled={pending} onClick={leave}>
          {t("cancel")}
        </Button>
      );
    return (
      <ConfirmDialog
        trigger={
          <Button type="button" variant="outline" size={size} disabled={pending}>
            {t("cancel")}
          </Button>
        }
        title={t("unsavedChanges")}
        confirmLabel={t("discardChanges")}
        cancelLabel={t("keepEditing")}
        destructive
        onConfirm={leave}
      />
    );
  };

  const shownText = (name: string, value: unknown) => {
    const spec = sections.flatMap((s) => s.fields).find((f) => f.name === name);
    if (value === "" || value === null || value === undefined || value === false) return revision("empty");
    if (value === true) return "✓";
    const options = [...(spec?.options ?? []), ...(spec?.groupedOptions ?? [])];
    const text = [value]
      .flat()
      .map((item) => options.find((option) => option.value === item)?.label ?? String(item))
      .join(", ");
    return text.length > 120 ? text.slice(0, 119) + "…" : text;
  };
  const revisedNote = revised?.changes ? (
    <Alert tone="warning" title={revision("title")}>
      {revised.changes.length ? (
        <ul className="space-y-2">
          {revised.changes.map((change) => (
            <li key={change.name}>
              <span className="[overflow-wrap:anywhere]">
                {revision("change", {
                  field: sections.flatMap((s) => s.fields).find((f) => f.name === change.name)?.label ?? change.name,
                  before: shownText(change.name, change.before),
                  after: shownText(change.name, change.after),
                })}
              </span>
              <span className="ms-1 font-medium">· {revision(change.kept ? "yours" : "taken")}</span>
              {change.kept ? (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="ms-2"
                  onClick={() => {
                    form.setValue(change.name, change.after, { shouldDirty: true });
                    setRevised((now) =>
                      now?.changes
                        ? {
                            ...now,
                            changes: now.changes.map((row) =>
                              row.name === change.name ? { ...row, kept: false } : row,
                            ),
                          }
                        : now,
                    );
                  }}
                >
                  {revision("useTheirs")}
                </Button>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
      <p className="mt-2">{revision(revised.changes.length ? "saveNow" : "elsewhere")}</p>
    </Alert>
  ) : null;

  if (platformLayout) {
    return (
      <form onSubmit={onSubmit} noValidate>
        {!readOnly && formState.isDirty ? <UnsavedNavigationGuard pending={pending} /> : null}
        <OptimusCreateFrame
          {...platformLayout}
          footer={
            readOnly ? undefined : (
              <div className="flex w-full flex-wrap items-center justify-end gap-2">
                {cancelAction("lg")}
                {allowCreateAnother ? (
                  <Button
                    type="button"
                    variant="outline"
                    size="lg"
                    disabled={pending}
                    onClick={() => void createAnother()}
                  >
                    {t("saveAndCreateAnother")}
                  </Button>
                ) : null}
                <Button type="submit" loading={pending}>
                  {submitLabel}
                </Button>
              </div>
            )
          }
        >
          {revisedNote}
          {sections.map((section, i) =>
            !section.fields.some(isShown) ? null : (
              <OptimusCreateSection
                key={i}
                title={section.title ?? platformLayout.title}
                description={section.description}
              >
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">{section.fields.map(renderField)}</div>
              </OptimusCreateSection>
            ),
          )}
          {moreButton}
          {footer}
        </OptimusCreateFrame>
      </form>
    );
  }
  return (
    <form onSubmit={onSubmit} noValidate className="space-y-6">
      {!readOnly && formState.isDirty ? <UnsavedNavigationGuard pending={pending} /> : null}
      {restorable ? (
        <Alert title={t("draftFound")}>
          <p>{t("draftNote")}</p>
          <div className="mt-2 flex flex-wrap gap-2">
            <Button type="button" size="sm" onClick={restoreDraft}>
              {t("draftRestore")}
            </Button>
            <Button type="button" size="sm" variant="outline" onClick={dropDraft}>
              {t("draftDiscard")}
            </Button>
          </div>
        </Alert>
      ) : null}
      {revisedNote}
      {sections.map((section, i) =>
        !section.fields.some(isShown) ? null : (
          <fieldset key={i} className="rounded-xl border border-border bg-surface p-5 shadow-xs">
            {section.title ? <legend className="sr-only">{section.title}</legend> : null}
            {section.title ? (
              <div className="mb-4">
                <h2 className="text-sm font-semibold">{section.title}</h2>
                {section.description ? <p className="mt-0.5 text-xs text-muted">{section.description}</p> : null}
              </div>
            ) : null}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              {section.fields.map(renderField)}
              {section.fields.some((f) => f.name === "phone" || f.name === "email") ? matchNote : null}
            </div>
          </fieldset>
        ),
      )}
      {moreButton}
      {footer}
      {!readOnly ? (
        <div className="action-dock flex flex-wrap items-center justify-end gap-2 px-3 py-2.5">
          {cancelAction()}
          {allowCreateAnother ? (
            <Button type="button" variant="outline" disabled={pending} onClick={() => void createAnother()}>
              {t("saveAndCreateAnother")}
            </Button>
          ) : null}
          {allowContinue ? (
            <Button type="button" variant="outline" disabled={pending} onClick={() => void submitRecord(false, true)()}>
              {t("saveAndContinue")}
            </Button>
          ) : null}
          <Button type="submit" loading={pending}>
            {submitLabel}
          </Button>
        </div>
      ) : null}
    </form>
  );
}
