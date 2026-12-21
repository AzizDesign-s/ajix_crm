"use client";

import { Boxes, Tags } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";
import {
  OptimusCreateFrame,
  OptimusCreateRail,
  OptimusCreateSection,
  OptimusField,
  optimusCreateButtonClass,
} from "@/components/platform/optimus-create-form";
import { Button } from "@/components/ui/button";
import { Breadcrumb } from "@/components/ui/page-header";
import { Checkbox } from "@/components/ui/controls";
import { Input, Textarea } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { useAction } from "@/hooks/use-action";
import { Link, useRouter } from "@/i18n/navigation";
import { packageSchema } from "@/lib/validation/schemas";
import { savePackage } from "./actions";
import { commercialCopy } from "./commercial-copy";
import { packageKeyForName } from "./optimus-package-key";

type PackageValues = {
  id?: string;
  key: string;
  name: string;
  description: string | null;
  tier: string;
  is_available: boolean;
};

const list = "/admin/packages";
const tiers = ["starter", "professional", "enterprise", "custom"];
const arabic = [
  "\u0627\u0644\u0623\u0633\u0627\u0633\u064a\u0629",
  "\u0627\u0644\u0627\u062d\u062a\u0631\u0627\u0641\u064a\u0629",
  "\u0627\u0644\u0645\u0624\u0633\u0633\u064a\u0629",
  "\u0627\u0644\u0645\u062e\u0635\u0635\u0629",
];

export function OptimusPackageForm({ initial }: { initial?: PackageValues }) {
  const locale = useLocale();
  const t = useTranslations("common");
  const a = useTranslations("admin");
  const nav = useTranslations("nav");
  const c = commercialCopy(locale);
  const router = useRouter();
  const { run, pending } = useAction();
  const [fields, setFields] = useState<PackageValues>(
    initial ?? { key: "", name: "", description: "", tier: "professional", is_available: true },
  );
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [dirty, setDirty] = useState(false);
  const [keyEdited, setKeyEdited] = useState(false);
  const detailPath = initial?.id ? list + "/" + initial.id : list;
  const edit = <K extends keyof PackageValues>(field: K, value: PackageValues[K]) => {
    if (field === "key" && initial?.id) return;
    setDirty(true);
    if (field === "key") setKeyEdited(true);
    const suggest = field === "name" && typeof value === "string" && !keyEdited && !initial?.id;
    setFields((old) => ({
      ...old,
      [field]: value,
      key:
        typeof value === "string" && field === "key"
          ? value
          : typeof value === "string" && field === "name"
            ? packageKeyForName(value, old.key, keyEdited, Boolean(initial?.id))
            : old.key,
    }));
    setErrors((old) =>
      Object.fromEntries(Object.entries(old).filter(([key]) => key !== field && !(suggest && key === "key"))),
    );
  };
  const keyHelp = initial?.id
    ? c.keyHelp
    : locale === "ar"
      ? "نقترح معرّفًا من الاسم عند الإمكان. يمكنك تعديله قبل الإنشاء. " + c.keyHelp
      : "Suggested from the name where possible. You can edit it before creating the package. " + c.keyHelp;
  const submit = () => {
    const result = packageSchema.safeParse(fields);
    if (!result.success) {
      setErrors(
        Object.fromEntries(
          result.error.issues.map((issue) => [
            String(issue.path[0]),
            String(issue.path[0]) === "key" ? c.keyHelp : issue.message,
          ]),
        ),
      );
      return;
    }
    void run(() => savePackage(result.data, initial?.id), {
      refresh: false,
      onSuccess: (data) => {
        setDirty(false);
        router.push(initial?.id ? detailPath : list + "/" + data.id + "?view=pricing");
        router.refresh();
      },
    });
  };

  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      <OptimusCreateFrame
        title={initial?.id ? c.settings : a("packageNew")}
        titleLevel={initial?.id ? 2 : 1}
        aside={
          <OptimusCreateRail
            label={locale === "ar" ? "\u0627\u0644\u0623\u0642\u0633\u0627\u0645" : "Sections"}
            items={
              initial?.id
                ? [{ key: "details", title: c.settings, href: "#package-details", current: true }]
                : [
                    { key: "details", title: c.detailsStep, href: "#package-details", current: true },
                    { key: "pricing", title: c.pricingStep },
                    { key: "publish", title: c.publishStep },
                  ]
            }
          />
        }
        breadcrumbs={
          !initial?.id ? (
            <Breadcrumb items={[{ label: nav("packages"), href: list }, { label: a("packageNew") }]} />
          ) : undefined
        }
        description={initial?.id ? c.keyHelp : c.catalog}
        icon={<Tags aria-hidden="true" />}
        footer={
          <>
            <Link
              href={detailPath}
              className={optimusCreateButtonClass("secondary")}
              onClick={(event) => {
                if (dirty && !window.confirm(t("unsavedChanges"))) event.preventDefault();
              }}
            >
              {t("cancel")}
            </Link>
            <Button variant="gradient" size="lg" type="submit" loading={pending}>
              {initial?.id ? t("save") : c.continue}
            </Button>
          </>
        }
      >
        <OptimusCreateSection
          title={initial?.id ? c.settings : c.detailsStep}
          titleId="package-details"
          icon={<Boxes aria-hidden="true" />}
        >
          <div className="grid gap-4 sm:grid-cols-2">
            <OptimusField label={t("name")} help={t("name")} error={errors.name} required>
              <Input
                name="name"
                value={fields.name}
                maxLength={80}
                onChange={(event) => edit("name", event.target.value)}
              />
            </OptimusField>
            <OptimusField label={c.packageKey} help={keyHelp} error={errors.key} required>
              <Input
                name="key"
                dir="ltr"
                value={fields.key}
                readOnly={Boolean(initial?.id)}
                maxLength={40}
                onChange={(event) => edit("key", event.target.value)}
              />
            </OptimusField>
            <OptimusField label={c.tier} help={c.pricing} error={errors.tier} required>
              <Select
                name="tier"
                value={fields.tier}
                options={tiers.map((value, index) => ({
                  value,
                  label: locale === "ar" ? (arabic[index] ?? value) : value,
                }))}
                onChange={(event) => edit("tier", event.target.value)}
              />
            </OptimusField>
            <div className="self-end rounded-md border border-border bg-surface p-3">
              <Checkbox
                label={t("active")}
                checked={fields.is_available}
                onCheckedChange={(value) => edit("is_available", value === true)}
              />
            </div>
            <OptimusField
              label={t("description")}
              help={t("description")}
              className="sm:col-span-2"
              error={errors.description}
            >
              <Textarea
                name="description"
                value={fields.description ?? ""}
                maxLength={500}
                rows={3}
                onChange={(event) => edit("description", event.target.value)}
              />
            </OptimusField>
          </div>
        </OptimusCreateSection>
      </OptimusCreateFrame>
    </form>
  );
}
