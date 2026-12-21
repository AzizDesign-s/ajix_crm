"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useEffect, useTransition, type ReactNode } from "react";
import { Controller, useForm, useWatch, type FieldValues, type Resolver } from "react-hook-form";
import { toast } from "sonner";
import type { ZodType } from "zod";
import { Button } from "@/components/ui/button";
import { OptimusCreateFrame, OptimusCreateSection } from "@/components/platform/optimus-create-form";
import createStyles from "@/components/platform/optimus-create-form.module.css";
import { Checkbox } from "@/components/ui/controls";
import { FormField } from "@/components/ui/form-field";
import { CurrencyInput, DateInput, DateTimeInput, Input, PhoneInput, Textarea } from "@/components/ui/input";
import { Select, type Option } from "@/components/ui/select";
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
};

export type FormSection = { title?: string; description?: string; fields: FieldSpec[] };

function toDateTimeLocal(value: unknown) {
  if (!value || typeof value !== "string") return "";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function RecordForm({
  schema,
  sections,
  defaultValues,
  action,
  submitLabel,
  redirectTo,
  cancelHref,
  readOnly = false,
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
  readOnly?: boolean;
  footer?: ReactNode;
  platformLayout?: { title: string; description?: string; actions?: ReactNode; aside?: ReactNode; icon?: ReactNode };
}) {
  const t = useTranslations("common");
  const router = useRouter();
  const localePath = useLocalePath();
  const [pending, startTransition] = useTransition();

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

  useEffect(() => {
    if (!formState.isDirty) return;
    const handler = (e: BeforeUnloadEvent) => {
      e.preventDefault();
    };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [formState.isDirty]);

  const onSubmit = handleSubmit((data) => {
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
    if (Object.keys(custom).length) payload.custom_fields = custom;

    startTransition(async () => {
      const result = await action(payload);
      if (!result.ok) {
        if (result.fieldErrors) {
          for (const [field, message] of Object.entries(result.fieldErrors)) setError(field, { message });
        }
        toast.error(result.error);
        return;
      }
      toast.success(result.message ?? t("saved"));
      reset(data);
      if (redirectTo) router.push(localePath(redirectTo.replace(":id", result.data?.id ?? "")));
      else router.refresh();
    });
  });

  const errorOf = (name: string) => {
    const parts = name.split(".");
    let node: unknown = formState.errors;
    for (const p of parts) node = (node as Record<string, unknown> | undefined)?.[p];
    return (node as { message?: string } | undefined)?.message;
  };

  const renderField = (f: FieldSpec) => {
    if (f.showWhen && !f.showWhen.in.includes(String(values[f.showWhen.field] ?? ""))) return null;
    if (f.type === "hidden") return <input key={f.name} type="hidden" {...register(f.name)} />;
    const disabled = readOnly || f.readOnly;
    const common = { disabled, placeholder: f.placeholder };
    let input: ReactNode;
    switch (f.type) {
      case "textarea":
        input = <Textarea {...register(f.name)} {...common} />;
        break;
      case "select": {
        const options = f.dependsOn
          ? (f.groupedOptions ?? []).filter((o) => o.group === String(values[f.dependsOn!] ?? ""))
          : (f.options ?? []);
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
    return (
      <FormField
        key={f.name}
        label={f.label}
        hint={f.hint}
        error={errorOf(f.name)}
        required={f.required}
        className={cn(f.span === 2 && "sm:col-span-2", platformLayout && createStyles.fieldBody)}
      >
        {input as never}
      </FormField>
    );
  };

  if (platformLayout) {
    return (
      <form onSubmit={onSubmit} noValidate>
        <OptimusCreateFrame
          {...platformLayout}
          footer={
            readOnly ? undefined : (
              <div className="flex w-full flex-wrap items-center justify-end gap-2">
                {cancelHref ? (
                  <Button type="button" variant="outline" size="lg" onClick={() => router.push(localePath(cancelHref))}>
                    {t("cancel")}
                  </Button>
                ) : null}
                <Button type="submit" variant="gradient" size="lg" loading={pending}>
                  {submitLabel}
                </Button>
              </div>
            )
          }
        >
          {sections.map((section, i) => (
            <OptimusCreateSection
              key={i}
              title={section.title ?? platformLayout.title}
              description={section.description}
              icon={platformLayout.icon}
            >
              <div className="grid gap-4 sm:grid-cols-2">{section.fields.map(renderField)}</div>
            </OptimusCreateSection>
          ))}
          {footer}
        </OptimusCreateFrame>
      </form>
    );
  }
  return (
    <form onSubmit={onSubmit} noValidate className="space-y-6">
      {sections.map((section, i) => (
        <fieldset key={i} className="rounded-xl border border-border bg-surface p-5 shadow-xs">
          {section.title ? <legend className="sr-only">{section.title}</legend> : null}
          {section.title ? (
            <div className="mb-4">
              <h2 className="text-sm font-semibold">{section.title}</h2>
              {section.description ? <p className="mt-0.5 text-xs text-muted">{section.description}</p> : null}
            </div>
          ) : null}
          <div className="grid gap-4 sm:grid-cols-2">{section.fields.map(renderField)}</div>
        </fieldset>
      ))}
      {footer}
      {!readOnly ? (
        <div className="sticky bottom-0 z-10 -mx-1 flex items-center justify-end gap-2 border-t border-border bg-background/90 px-1 py-3 backdrop-blur">
          {cancelHref ? (
            <Button variant="outline" onClick={() => router.push(localePath(cancelHref))}>
              {t("cancel")}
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
