"use client";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { useAction } from "@/hooks/use-action";
import { saveQuotationDesign, saveQuotationNumbering } from "./document-settings-action";
import {
  designAccents,
  numberYears,
  type DesignAccent,
  type QuotationDesign,
  type QuotationNumbering,
} from "./document-settings-model";

export function QuotationNumberSettings({ value, writable }: { value: QuotationNumbering; writable: boolean }) {
  const t = useTranslations("quotationDocumentSettings");
  const c = useTranslations("common");
  const { run, pending } = useAction();
  return (
    <Card>
      <CardHeader title={t("numbering")} description={t("numberingHelp")} />
      <CardBody>
        <form
          className="grid gap-3 sm:grid-cols-3"
          onSubmit={(event) => {
            event.preventDefault();
            const form = new FormData(event.currentTarget);
            const next = Number(form.get("next"));
            const year = String(form.get("year"));
            void run(() =>
              saveQuotationNumbering({
                year,
                digits: Number(form.get("digits")),
                // Left alone, the count simply continues.
                next: next === value.next ? null : next,
              }),
            );
          }}
        >
          <FormField label={t("year")}>
            <Select
              name="year"
              defaultValue={value.year}
              disabled={!writable}
              options={numberYears.map((key) => ({ value: key, label: t(`years.${key}`) }))}
            />
          </FormField>
          <FormField label={t("digits")}>
            <Input
              name="digits"
              type="number"
              min={3}
              max={8}
              required
              defaultValue={value.digits}
              disabled={!writable}
            />
          </FormField>
          <FormField label={t("next")} hint={t("nextHelp")}>
            <Input
              name="next"
              type="number"
              min={1}
              max={9999999}
              required
              defaultValue={value.next}
              disabled={!writable}
            />
          </FormField>
          <p className="text-sm sm:col-span-3">
            {t("example")}: <bdi className="font-mono">{value.example}</bdi>
          </p>
          {writable ? (
            <div className="sm:col-span-3">
              <Button type="submit" loading={pending}>
                {c("save")}
              </Button>
            </div>
          ) : null}
        </form>
      </CardBody>
    </Card>
  );
}

const switches = ["logo", "tax_number", "discount", "signature"] as const;

export function QuotationDesignSettings({ design, writable }: { design: QuotationDesign; writable: boolean }) {
  const t = useTranslations("quotationDocumentSettings");
  const c = useTranslations("common");
  const { run, pending } = useAction();
  const [accent, setAccent] = useState<DesignAccent>(design.accent);
  return (
    <Card>
      <CardHeader title={t("design")} description={t("designHelp")} />
      <CardBody>
        <form
          className="grid gap-4 sm:grid-cols-2"
          onSubmit={(event) => {
            event.preventDefault();
            const form = new FormData(event.currentTarget);
            void run(() =>
              saveQuotationDesign({
                accent,
                ...Object.fromEntries(switches.map((key) => [key, form.get(key) === "on"])),
                footer: form.get("footer"),
                footer_ar: form.get("footer_ar"),
              }),
            );
          }}
        >
          <fieldset className="space-y-2 sm:col-span-2" disabled={!writable}>
            <legend className="text-sm font-medium">{t("accent")}</legend>
            <div className="flex flex-wrap gap-3">
              {(Object.keys(designAccents) as DesignAccent[]).map((key) => (
                <label key={key} className="flex items-center gap-2 text-sm">
                  <input type="radio" name="accent" checked={accent === key} onChange={() => setAccent(key)} />
                  <span
                    aria-hidden
                    className="size-4 rounded-full border border-border"
                    style={{ backgroundColor: designAccents[key] }}
                  />
                  {t(`accents.${key}`)}
                </label>
              ))}
            </div>
          </fieldset>
          <fieldset className="grid gap-2 sm:col-span-2 sm:grid-cols-2" disabled={!writable}>
            <legend className="mb-2 text-sm font-medium">{t("show")}</legend>
            {switches.map((key) => (
              <label key={key} className="flex items-center gap-2 text-sm">
                <input type="checkbox" name={key} defaultChecked={design[key]} />
                {t(`shows.${key}`)}
              </label>
            ))}
          </fieldset>
          <FormField label={t("footer")}>
            <Input name="footer" dir="ltr" maxLength={160} defaultValue={design.footer} disabled={!writable} />
          </FormField>
          <FormField label={t("footerAr")}>
            <Input name="footer_ar" dir="rtl" maxLength={160} defaultValue={design.footer_ar} disabled={!writable} />
          </FormField>
          {writable ? (
            <div className="sm:col-span-2">
              <Button type="submit" loading={pending}>
                {c("save")}
              </Button>
            </div>
          ) : null}
        </form>
      </CardBody>
    </Card>
  );
}
