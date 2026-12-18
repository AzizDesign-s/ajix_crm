"use client";
import Image from "next/image";
import { useEffect, useState } from "react";
import { BrandMark } from "@/components/layouts/brand-lockup";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Alert } from "@/components/ui/feedback";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { ConfirmDialog } from "@/components/ui/overlay";
import { useAction } from "@/hooks/use-action";
import { savePlatformBranding } from "./settings-branding-actions";
import {
  DEFAULT_BRAND_COLORS,
  LOGO_FILE_LIMIT,
  LOGO_MIME_TYPES,
  normalizeBrandColor,
  platformBrandScope,
  type Branding,
} from "./settings-branding-model";

const en = {
  title: "Platform branding",
  intro: "Customize the Super Admin console. Workspace branding and sign-in remain separate.",
  logo: "Platform logo",
  logoHint: "PNG, JPEG or WebP. Up to 1 MB and 2048 pixels per side. Animated images and SVG aren’t accepted.",
  logoError: "Choose a supported logo up to 1 MB.",
  useDefaultLogo: "Use default logo",
  cancelLogo: "Keep saved logo",
  primary: "Primary color",
  accent: "Accent color",
  colorHint: "Use a six-digit hex color, for example #2451BB.",
  defaultColor: "Use default",
  colorError: "Enter a six-digit hex color.",
  preview: "Preview",
  previewAction: "Primary action",
  previewHint: "The console adjusts color contrast in light and dark themes.",
  save: "Save branding",
  reset: "Reset branding",
  resetBody: "Restore the default AJIX logo and colors for the Super Admin console.",
  cancel: "Cancel",
  saved: "Platform branding saved.",
  unavailable: "Couldn’t load platform branding. Refresh this page before making changes.",
};
const ar: typeof en = {
  title: "الهوية البصرية للمنصة",
  intro: "خصص لوحة المشرف العام. تظل هوية مساحات العمل وصفحة تسجيل الدخول منفصلتين.",
  logo: "شعار المنصة",
  logoHint: "PNG أو JPEG أو WebP، حتى ١ ميغابايت و٢٠٤٨ بكسل لكل جانب. لا تُقبل الصور المتحركة أو SVG.",
  logoError: "اختر شعارًا مدعومًا بحجم لا يتجاوز ١ ميغابايت.",
  useDefaultLogo: "استخدام الشعار الافتراضي",
  cancelLogo: "الاحتفاظ بالشعار المحفوظ",
  primary: "اللون الأساسي",
  accent: "اللون المميز",
  colorHint: "استخدم لونًا سداسيًا من ست خانات، مثل ‎#2451BB.",
  defaultColor: "استخدام الافتراضي",
  colorError: "أدخل لونًا سداسيًا من ست خانات.",
  preview: "معاينة",
  previewAction: "الإجراء الرئيسي",
  previewHint: "تضبط لوحة التحكم تباين الألوان في الوضعين الفاتح والداكن.",
  save: "حفظ الهوية البصرية",
  reset: "استعادة الهوية الافتراضية",
  resetBody: "استعد شعار AJIX وألوانه الافتراضية للوحة المشرف العام.",
  cancel: "إلغاء",
  saved: "تم حفظ الهوية البصرية للمنصة.",
  unavailable: "تعذر تحميل الهوية البصرية. حدّث الصفحة قبل إجراء التغييرات.",
};

export function BrandingSettingsForm({
  initial,
  locale,
  unavailable,
}: {
  initial: Branding;
  locale: string;
  unavailable: boolean;
}) {
  const c = locale === "ar" ? ar : en;
  const [primary, setPrimary] = useState(initial.primary ?? "");
  const [accent, setAccent] = useState(initial.accent ?? "");
  const [file, setFile] = useState<File | null>(null);
  const [remove, setRemove] = useState(false);
  const [fileError, setFileError] = useState(false);
  const [fileKey, setFileKey] = useState(0);
  const [objectUrl, setObjectUrl] = useState<string | null>(null);
  const { run, pending } = useAction();
  useEffect(
    () => () => {
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    },
    [objectUrl],
  );
  const logo = file ? objectUrl : remove ? null : initial.logo;
  const validPrimary = normalizeBrandColor(primary),
    validAccent = normalizeBrandColor(accent);
  const colorValid = (!primary || !!validPrimary) && (!accent || !!validAccent);
  const dirty = validPrimary !== initial.primary || validAccent !== initial.accent || Boolean(file) || remove;

  const save = (reset = false) => {
    const payload = new FormData();
    payload.set("primary", reset ? "" : (validPrimary ?? ""));
    payload.set("accent", reset ? "" : (validAccent ?? ""));
    payload.set("logoMode", reset || remove ? "remove" : file ? "replace" : "keep");
    if (file && !reset && !remove) payload.set("logo", file);
    return run(() => savePlatformBranding(payload), {
      successMessage: c.saved,
      onSuccess: () => {
        setFile(null);
        setObjectUrl(null);
        setRemove(false);
        setFileError(false);
        setFileKey((k) => k + 1);
        if (reset) {
          setPrimary("");
          setAccent("");
        }
      },
    });
  };
  const colors = [
    { key: "primary", label: c.primary, value: primary, set: setPrimary, fallback: DEFAULT_BRAND_COLORS.primary },
    { key: "accent", label: c.accent, value: accent, set: setAccent, fallback: DEFAULT_BRAND_COLORS.accent },
  ];

  return (
    <div className="grid items-start gap-4 lg:grid-cols-2">
      <Card>
        <CardHeader title={c.title} description={c.intro} />
        <CardBody className="space-y-4">
          {unavailable ? <Alert tone="warning">{c.unavailable}</Alert> : null}
          <FormField label={c.logo} hint={c.logoHint} error={fileError ? c.logoError : undefined}>
            <Input
              key={fileKey}
              type="file"
              accept={LOGO_MIME_TYPES.join(",")}
              disabled={pending || unavailable}
              onChange={(event) => {
                const chosen = event.target.files?.[0] ?? null;
                setRemove(false);
                const invalid = Boolean(
                  chosen &&
                  (!LOGO_MIME_TYPES.some((type) => type === chosen.type) ||
                    !chosen.size ||
                    chosen.size > LOGO_FILE_LIMIT),
                );
                setFileError(invalid);
                setFile(invalid ? null : chosen);
                setObjectUrl(!invalid && chosen ? URL.createObjectURL(chosen) : null);
              }}
            />
          </FormField>
          <div className="flex flex-wrap gap-2">
            {initial.logo || file ? (
              <Button
                variant="outline"
                size="sm"
                disabled={pending || unavailable}
                onClick={() => {
                  setFile(null);
                  setObjectUrl(null);
                  setFileKey((k) => k + 1);
                  setRemove(Boolean(initial.logo));
                  setFileError(false);
                }}
              >
                {c.useDefaultLogo}
              </Button>
            ) : null}
            {remove ? (
              <Button variant="ghost" size="sm" disabled={pending || unavailable} onClick={() => setRemove(false)}>
                {c.cancelLogo}
              </Button>
            ) : null}
          </div>
          {colors.map((color) => (
            <div key={color.key} className="flex flex-wrap items-end gap-2">
              <div className="min-w-40 flex-1">
                <FormField
                  label={color.label}
                  hint={c.colorHint}
                  error={color.value && !normalizeBrandColor(color.value) ? c.colorError : undefined}
                >
                  <Input
                    dir="ltr"
                    value={color.value}
                    placeholder={color.fallback.toUpperCase()}
                    maxLength={7}
                    spellCheck={false}
                    disabled={pending || unavailable}
                    onChange={(e) => color.set(e.target.value)}
                  />
                </FormField>
              </div>
              <Input
                type="color"
                className="w-12"
                aria-label={color.label}
                value={normalizeBrandColor(color.value) ?? color.fallback}
                disabled={pending || unavailable}
                onChange={(e) => color.set(e.target.value)}
              />
              <Button
                variant="outline"
                size="sm"
                disabled={pending || unavailable || !color.value}
                onClick={() => color.set("")}
              >
                {c.defaultColor}
              </Button>
            </div>
          ))}
          <div className="flex flex-wrap gap-2">
            <Button
              disabled={unavailable || !colorValid || !dirty || fileError}
              loading={pending}
              onClick={() => void save()}
            >
              {c.save}
            </Button>
            <ConfirmDialog
              trigger={
                <Button
                  variant="outline"
                  disabled={unavailable || pending || !(initial.logo || initial.primary || initial.accent || dirty)}
                >
                  {c.reset}
                </Button>
              }
              title={c.reset}
              body={c.resetBody}
              confirmLabel={c.reset}
              cancelLabel={c.cancel}
              onConfirm={() => save(true)}
            />
          </div>
        </CardBody>
      </Card>
      <div {...platformBrandScope({ primary: validPrimary, accent: validAccent })} data-brand-preview>
        <Card>
          <CardHeader title={c.preview} description={c.previewHint} />
          <CardBody className="flex flex-wrap items-center gap-4">
            {logo ? (
              <Image src={logo} width={52} height={52} alt="" unoptimized className="size-13 object-contain" />
            ) : (
              <BrandMark className="size-13" />
            )}
            <span className="font-semibold text-primary">AJIX CRM</span>
            <span className="size-6 rounded-full bg-[var(--accent-500)]" aria-label={c.accent} />
            <span className="rounded-md bg-primary px-3 py-2 text-sm text-primary-foreground">{c.previewAction}</span>
          </CardBody>
        </Card>
      </div>
    </div>
  );
}
