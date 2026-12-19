"use client";
import { useLocale } from "next-intl";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Alert } from "@/components/ui/feedback";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { CURRENCIES, TIMEZONES } from "@/config/site";
import { useAction } from "@/hooks/use-action";
import { billingDefaultsSchema, generalSettingsSchema, regionalSchema } from "./settings-config";
import { updateSettingsSection } from "./settings-config-actions";
import { settingsHubCopy } from "./settings-hub-copy";

type Section = "general" | "regional" | "business";
const schemas = { general: generalSettingsSchema, regional: regionalSchema, business: billingDefaultsSchema };
export function SettingsConfigForm({ section, initial }: { section: Section; initial: Record<string, string> }) {
  const c = settingsHubCopy(useLocale());
  const [values, setValues] = useState(initial);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [lastSaved, setLastSaved] = useState(initial);
  const dirty = Object.keys(values).some((key) => values[key] !== lastSaved[key]);
  const { run, pending } = useAction();
  const set = (key: string, value: string) => {
    setValues((prev) => ({ ...prev, [key]: value }));
    setErrors((prev) => {
      const next = { ...prev };
      delete next[key];
      return next;
    });
  };
  const save = () => {
    const parsed = schemas[section].safeParse(values);
    if (!parsed.success) {
      setErrors(Object.fromEntries(parsed.error.issues.map((e) => [String(e.path[0]), c.validation])));
      return;
    }
    void run(() => updateSettingsSection(section, parsed.data), {
      successMessage: c.settingsSaved,
      onSuccess: () => {
        setLastSaved(values);
        setErrors({});
      },
    });
  };
  const input = (key: string, label: string, type = "text", required = false, hint?: string) => (
    <FormField
      label={label}
      error={errors[key]}
      required={required}
      hint={hint}
      optionalLabel={required ? undefined : c.optional}
    >
      <Input
        type={type}
        value={values[key] ?? ""}
        onChange={(e) => set(key, e.target.value)}
        disabled={pending}
        min={type === "number" ? 1 : undefined}
        max={type === "number" ? 365 : undefined}
        step={type === "number" ? 1 : undefined}
        maxLength={type === "number" ? undefined : 300}
        dir={type === "url" || type === "email" ? "ltr" : undefined}
      />
    </FormField>
  );
  const pick = (key: string, label: string, options: { value: string; label: string }[]) => (
    <FormField label={label} required error={errors[key]}>
      <Select value={values[key]} onChange={(e) => set(key, e.target.value)} options={options} disabled={pending} />
    </FormField>
  );
  return (
    <form
      noValidate
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
    >
      {section === "general" ? (
        <>
          <Card>
            <CardHeader title={c.platformIdentity} description={c.identityNote} />
            <CardBody className="grid gap-4 sm:grid-cols-2">
              {input("name", c.name, "text", true)}
              {input("company", c.company, "text", true)}
              {input("website", c.website, "url")}
              {input("support_email", c.support, "email")}
              {input("trn", c.trn)}
            </CardBody>
          </Card>
          <Card>
            <CardHeader title={c.legal} description={c.legalNote} />
            <CardBody className="grid gap-4 sm:grid-cols-2">
              {input("terms_url", c.terms, "url")}
              {input("privacy_url", c.privacy, "url")}
              {input("dpa_url", c.dpa, "url")}
            </CardBody>
          </Card>
        </>
      ) : null}
      {section === "regional" ? (
        <Card>
          <CardHeader title={c.regional} description={c.regionNote} />
          <CardBody className="grid gap-4 sm:grid-cols-2">
            {pick("default_locale", c.defaultLocale, [
              { value: "en", label: "English" },
              { value: "ar", label: "العربية" },
            ])}
            {pick(
              "default_timezone",
              c.defaultTimezone,
              TIMEZONES.map((value) => ({ value, label: value })),
            )}
            {pick(
              "default_currency",
              c.defaultCurrency,
              CURRENCIES.map((value) => ({ value, label: value })),
            )}
            <p className="self-center text-sm text-muted">{c.languages}: English · العربية</p>
          </CardBody>
        </Card>
      ) : null}
      {section === "business" ? (
        <Card>
          <CardHeader title={c.invoiceTerms} description={c.invoiceNote} />
          <CardBody className="max-w-sm">
            {input("invoice_due_days", c.invoiceDays, "number", true, c.daysHint)}
          </CardBody>
        </Card>
      ) : null}
      {Object.keys(errors).length ? <Alert tone="danger">{c.validation}</Alert> : null}
      <div className="flex justify-end gap-2">
        <Button type="submit" disabled={!dirty} loading={pending}>
          {c.save}
        </Button>
      </div>
    </form>
  );
}
