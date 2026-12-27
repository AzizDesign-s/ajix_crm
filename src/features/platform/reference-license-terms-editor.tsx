"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { saveReferenceLicenseTerm } from "./reference-license-terms-action";
import { licenseKeys, type referenceTerms } from "./reference-license-terms-model";
import type { z } from "zod";

export function ReferenceLicenseTermsEditor({
  versionId,
  model,
  locale,
}: {
  versionId: string;
  model: z.infer<typeof referenceTerms>;
  locale: string;
}) {
  const ar = locale === "ar";
  const t = (en: string, arabic: string) => (ar ? arabic : en);
  const router = useRouter();
  const [pending, start] = useTransition();
  const [notice, setNotice] = useState("");
  const minor = t("minor units", "الوحدات النقدية الصغرى");
  const keys = { full: t("Full", "كامل"), lite: t("Lite", "خفيف"), billing: t("Billing", "الفوترة") };
  const format = new Intl.NumberFormat(locale);
  return (
    <div className="space-y-4 p-4 sm:p-5">
      {model.published ? (
        <p className="text-sm text-muted">
          {t("Published reference terms are read-only.", "الشروط المرجعية المنشورة للقراءة فقط.")}
        </p>
      ) : (
        <p className="text-sm text-muted">
          {t(
            "Use whole nonnegative numbers. Leave all three fields blank and save to remove a draft term. Zero is a recorded value.",
            "استخدم أعداداً صحيحة غير سالبة. اترك الحقول الثلاثة فارغة واحفظ لإزالة بند المسودة. الصفر قيمة مسجلة.",
          )}
        </p>
      )}
      <div className="grid gap-3 lg:grid-cols-3">
        {licenseKeys.map((key) => {
          const row = model.terms.find((r) => r.license_key === key);
          const fields = [
            { name: "capacity", value: row?.seat_capacity, label: t("Reference seats", "المقاعد المرجعية") },
            {
              name: "monthly",
              value: row?.monthly_price_minor,
              label: t("Monthly", "شهري") + " (" + model.currency + " " + minor + ")",
            },
            {
              name: "annual",
              value: row?.annual_price_minor,
              label: t("Annual", "سنوي") + " (" + model.currency + " " + minor + ")",
            },
          ];
          return (
            <form
              className="space-y-3 rounded-lg border border-border p-3"
              key={key + JSON.stringify(row)}
              onSubmit={(event) => {
                event.preventDefault();
                const fields = new FormData(event.currentTarget);
                if (model.published) return;
                setNotice("");
                start(async () => {
                  const result = await saveReferenceLicenseTerm(versionId, fields);
                  setNotice(
                    result === "saved"
                      ? t("Reference term saved.", "تم حفظ البند المرجعي.")
                      : result === "invalid"
                        ? t("Use valid whole nonnegative numbers.", "أدخل أعداداً صحيحة غير سالبة وصالحة.")
                        : t(
                            "Could not save this draft term. Refresh and try again.",
                            "تعذر حفظ بند المسودة. حدّث الصفحة وحاول مجدداً.",
                          ),
                  );
                  if (result === "saved") router.refresh();
                });
              }}
            >
              <input type="hidden" name="license" value={key} />
              <h3 className="font-semibold">{keys[key]}</h3>
              {fields.map((field) =>
                model.published ? (
                  <p className="text-sm" key={field.name}>
                    {field.label}: {field.value == null ? t("Not set", "غير مضبوط") : format.format(field.value)}
                  </p>
                ) : (
                  <label className="block space-y-1 text-sm" key={field.name}>
                    <span>{field.label}</span>
                    <Input
                      dir="ltr"
                      name={field.name}
                      defaultValue={field.value ?? ""}
                      disabled={pending}
                      inputMode="numeric"
                      maxLength={14}
                      pattern="[0-9]*"
                    />
                  </label>
                ),
              )}
              {model.published ? null : (
                <Button type="submit" variant="outline" disabled={pending}>
                  {t("Save reference term", "حفظ البند المرجعي")}
                </Button>
              )}
            </form>
          );
        })}
      </div>
      <p role="status" className="text-sm">
        {pending ? t("Saving…", "جارٍ الحفظ…") : notice}
      </p>
    </div>
  );
}
