"use client";
import { useActionState } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import { fieldClass } from "@/components/ui/field-class";
import { completeWorkspaceOffboarding } from "./workspace-offboarding-action";

export function WorkspaceOffboardingForm({
  member,
  options,
}: {
  member: string;
  options: { id: string; name: string }[];
}) {
  const t = useTranslations("offboardingPreview");
  const [status, action, pending] = useActionState(completeWorkspaceOffboarding.bind(null, member), "");
  if (!options.length) return <p className="text-sm text-muted">{t("noRecipient")}</p>;
  return (
    <details className="rounded-lg border border-border px-4 py-3">
      <summary className="cursor-pointer text-sm font-medium">{t("complete")}</summary>
      <form action={action} className="mt-3 space-y-3">
        <p className="text-xs leading-relaxed text-muted">{t("scope")}</p>
        <FormField label={t("recipient")} required>
          <select className={fieldClass + " h-9"} name="recipient" defaultValue="">
            <option value="" disabled>
              {t("chooseRecipient")}
            </option>
            {options.map((o) => (
              <option key={o.id} value={o.id}>
                {o.name}
              </option>
            ))}
          </select>
        </FormField>
        <label className="flex items-start gap-2 text-sm">
          <input required type="checkbox" name="confirm" value="yes" />
          {t("confirm")}
        </label>
        <Button type="submit" variant="danger-outline" size="sm" loading={pending}>
          {t("complete")}
        </Button>
        {status === "saved" ? (
          <p role="status" className="text-sm">
            {t("completed")}
          </p>
        ) : status === "failed" ? (
          <p role="alert" className="text-sm text-danger">
            {t("completionFailed")}
          </p>
        ) : null}
      </form>
    </details>
  );
}
