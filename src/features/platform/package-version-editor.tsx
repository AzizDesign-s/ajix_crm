"use client";

import { Boxes, CreditCard, Tags } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  OptimusCreateFrame,
  OptimusCreateRail,
  OptimusCreateSection,
  OptimusField,
  optimusCreateButtonStyle,
} from "@/components/platform/optimus-create-form";
import { Input, Textarea } from "@/components/ui/input";
import { Modal } from "@/components/ui/overlay";
import { Select } from "@/components/ui/select";
import { CURRENCIES } from "@/config/site";
import { useAction } from "@/hooks/use-action";
import { formatCurrency, formatNumber } from "@/lib/utils";
import { packageVersionSchema } from "@/lib/validation/schemas";
import { savePackageVersion } from "./actions";
import { commercialCopy } from "./commercial-copy";

type Module = { key: string; name: string; category: string };
export type VersionSeed = {
  id: string;
  currency: string;
  monthly_price: number | null;
  annual_price: number | null;
  user_limit: number | null;
  storage_limit_mb: number | null;
  trial_days: number;
  notes: string | null;
  modules: Record<string, string>;
};
const numeric = ["monthly_price", "annual_price", "user_limit", "storage_limit_mb", "trial_days"] as const;

export function PackageVersionEditor({
  packageId,
  modules,
  source,
  draftId,
}: {
  packageId: string;
  modules: Module[];
  source: VersionSeed | null;
  draftId?: string;
}) {
  const locale = useLocale();
  const c = commercialCopy(locale);
  const t = useTranslations("admin");
  const tc = useTranslations("common");
  const { run, pending } = useAction();
  const [fields, setFields] = useState({
    currency: source?.currency ?? "AED",
    monthly_price: String(source?.monthly_price ?? ""),
    annual_price: String(source?.annual_price ?? ""),
    user_limit: String(source?.user_limit ?? ""),
    storage_limit_mb: String(source?.storage_limit_mb ?? ""),
    trial_days: String(source?.trial_days ?? 14),
    notes: source?.notes ?? "",
  });
  const [selections, setSelections] = useState(() =>
    Object.fromEntries(
      modules.map((m) => [m.key, m.category === "system" ? "included" : (source?.modules[m.key] ?? "none")]),
    ),
  );
  const [errors, setErrors] = useState<Partial<Record<keyof typeof fields, string>>>({});
  const [review, setReview] = useState(false);
  const fieldLabels = {
    monthly_price: t("monthlyPrice"),
    annual_price: t("annualPrice"),
    user_limit: t("userLimit"),
    storage_limit_mb: t("storageLimit"),
    trial_days: t("trialDays"),
  };
  const groups = [
    ["system", c.moduleSystem],
    ["base", c.moduleBase],
    ["optional", c.moduleOptional],
  ] as const;
  const options = [
    { value: "included", label: t("included") },
    { value: "optional", label: t("optionalModule") },
    { value: "none", label: t("notIncluded") },
  ];
  const update = (key: keyof typeof fields, value: string) => {
    setFields((prev) => ({ ...prev, [key]: value }));
    setErrors((prev) => ({ ...prev, [key]: undefined }));
  };
  function validate(publish: boolean) {
    const result = packageVersionSchema.safeParse({ ...fields, modules: selections, publish });
    if (!result.success) {
      const next: Partial<Record<keyof typeof fields, string>> = {};
      for (const issue of result.error.issues) {
        const field = String(issue.path[0]) as keyof typeof fields;
        if (field in fields) next[field] = locale === "ar" ? "تحقق من القيمة المدخلة" : issue.message;
      }
      setErrors(next);
      return null;
    }
    setErrors({});
    return result.data;
  }
  function save(publish: boolean) {
    const data = validate(publish);
    if (data)
      void run(() => savePackageVersion(packageId, data, draftId), {
        successMessage: publish ? t("published") : tc("saved"),
        onSuccess: () => setReview(false),
      });
  }
  const summaryPrice = (s: string) => (s === "" ? c.noPrice : formatCurrency(Number(s), fields.currency, locale));
  const chosen = modules.filter((m) => selections[m.key] && selections[m.key] !== "none");

  return (
    <>
      <form
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          save(false);
        }}
      >
        <OptimusCreateFrame
          title={draftId ? c.editDraft : c.pricingStep}
          titleLevel={2}
          aside={
            <OptimusCreateRail
              label={locale === "ar" ? "\u0627\u0644\u0623\u0642\u0633\u0627\u0645" : "Sections"}
              items={[
                { key: "pricing", title: c.pricingStep, href: "#package-pricing" },
                ...groups
                  .filter(([category]) => modules.some((module) => module.category === category))
                  .map(([key, title]) => ({ key, title, href: "#package-modules-" + key })),
              ]}
            />
          }
          description={source && !draftId ? c.fromCurrent : t("versionImmutable")}
          icon={<Tags aria-hidden="true" />}
          footer={
            <>
              {" "}
              <Button type="submit" variant="outline" size="lg" loading={pending}>
                {c.saveDraft}
              </Button>
              <Button
                variant="gradient"
                size="lg"
                className={optimusCreateButtonStyle}
                disabled={pending || !modules.length}
                onClick={() => {
                  if (validate(true)) setReview(true);
                }}
              >
                {c.review}
              </Button>
            </>
          }
        >
          <OptimusCreateSection
            titleId="package-pricing"
            title={c.pricingStep}
            icon={<CreditCard aria-hidden="true" />}
          >
            <div className="grid gap-4 sm:grid-cols-2">
              <OptimusField label={tc("currency")} help={tc("currency")} required error={errors.currency}>
                <Select
                  name="currency"
                  options={CURRENCIES.map((value) => ({ value, label: value }))}
                  value={fields.currency}
                  onChange={(e) => update("currency", e.target.value)}
                />
              </OptimusField>
              {numeric.map((key) => (
                <OptimusField
                  key={key}
                  label={fieldLabels[key]}
                  help={key.endsWith("price") ? c.noPrice : fieldLabels[key]}
                  error={errors[key]}
                >
                  <Input
                    name={key}
                    type="number"
                    min={key === "user_limit" || key === "storage_limit_mb" ? 1 : 0}
                    step={key.endsWith("price") ? "0.01" : "1"}
                    max={key === "trial_days" ? 365 : undefined}
                    value={fields[key]}
                    onChange={(e) => update(key, e.target.value)}
                  />
                </OptimusField>
              ))}
              <OptimusField
                label={tc("notes")}
                help={t("versionImmutable")}
                error={errors.notes}
                className="sm:col-span-2"
              >
                <Textarea
                  name="notes"
                  rows={2}
                  maxLength={500}
                  value={fields.notes}
                  onChange={(e) => update("notes", e.target.value)}
                />
              </OptimusField>
            </div>
          </OptimusCreateSection>
          {groups.map(([category, label]) => {
            const group = modules.filter((m) => m.category === category);
            if (!group.length) return null;
            return (
              <OptimusCreateSection
                key={category}
                titleId={"package-modules-" + category}
                title={label}
                icon={<Boxes aria-hidden="true" />}
              >
                <div className="divide-y divide-border">
                  {group.map((m) => (
                    <div
                      key={m.key}
                      className="flex min-h-11 flex-wrap items-center justify-between gap-2 px-3 py-2 text-sm"
                    >
                      <span>{m.name}</span>
                      {category === "system" ? (
                        <Badge>{c.moduleLocked}</Badge>
                      ) : (
                        <Select
                          aria-label={m.name}
                          className="w-40"
                          value={selections[m.key]}
                          options={options}
                          onChange={(e) => setSelections((prev) => ({ ...prev, [m.key]: e.target.value }))}
                        />
                      )}
                    </div>
                  ))}
                </div>
              </OptimusCreateSection>
            );
          })}
        </OptimusCreateFrame>
      </form>
      <Modal
        open={review}
        onOpenChange={(open) => {
          if (!pending) setReview(open);
        }}
        title={c.publishStep}
        description={c.reviewBody}
        footer={
          <>
            <Button variant="outline" disabled={pending} onClick={() => setReview(false)}>
              {tc("cancel")}
            </Button>
            <Button loading={pending} onClick={() => save(true)}>
              {t("publish")}
            </Button>
          </>
        }
      >
        <dl className="grid grid-cols-2 gap-3 text-sm">
          {[
            ["monthly_price", summaryPrice(fields.monthly_price)],
            ["annual_price", summaryPrice(fields.annual_price)],
            ...numeric
              .slice(2)
              .map((key) => [key, fields[key] === "" ? "—" : formatNumber(Number(fields[key]), locale)]),
          ].map(([key, value]) => (
            <div key={key}>
              <dt className="text-muted">{fieldLabels[key as keyof typeof fieldLabels]}</dt>
              <dd className="font-semibold">{value}</dd>
            </div>
          ))}
        </dl>
        <ul className="mt-4 flex flex-wrap gap-2" aria-label={c.pricing}>
          {chosen.map((m) => (
            <li key={m.key}>
              <Badge>
                {m.name}
                {selections[m.key] === "optional" ? " · " + t("optionalModule") : ""}
              </Badge>
            </li>
          ))}
        </ul>
        {!chosen.length ? <p className="mt-3 text-sm text-muted">{c.noModules}</p> : null}
      </Modal>
    </>
  );
}
