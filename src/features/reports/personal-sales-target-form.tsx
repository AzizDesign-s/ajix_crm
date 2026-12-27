"use client";
import { useActionState } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import { fieldClass } from "@/components/ui/field-class";
import { Input } from "@/components/ui/input";
import { savePersonalSalesTarget } from "./personal-sales-target-action";

export function PersonalSalesTargetForm({
  month,
  currency,
  recipients,
}: {
  month: string;
  currency: string;
  recipients: { id: string; name: string }[];
}) {
  const t = useTranslations("personalSalesTarget");
  const [result, submit, pending] = useActionState(savePersonalSalesTarget.bind(null, month, currency), "");
  return (
    <details className="rounded-lg border border-border">
      <summary className="cursor-pointer px-4 py-3 text-sm font-semibold">{t("allocate")}</summary>
      <form action={submit} className="space-y-3 border-t border-border p-4">
        <p className="text-xs text-muted">{t("allocateHint")}</p>
        <fieldset className="grid gap-3 sm:grid-cols-2" disabled={pending}>
          <FormField label={t("member")} required>
            <select name="member" className={fieldClass + " h-9"} defaultValue="">
              <option value="" disabled>
                {t("choose")}
              </option>
              {recipients.map((option) => (
                <option key={option.id} value={option.id}>
                  {option.name || t("unnamed")} · {option.id.slice(0, 8)}
                </option>
              ))}
            </select>
          </FormField>
          <FormField label={t("amount", { currency })} required>
            <Input name="target" type="number" step="0.01" min="0.01" max="999999999999.99" />
          </FormField>
        </fieldset>
        <Button type="submit" size="sm" loading={pending}>
          {t("save")}
        </Button>
        {result === "saved" || result === "unchanged" ? (
          <p role="status" className="text-sm">
            {t(result)}
          </p>
        ) : null}
        {result === "stale" || result === "invalid" || result === "failed" ? (
          <p role="alert" className="text-sm text-danger">
            {t(result)}
          </p>
        ) : null}
      </form>
    </details>
  );
}
