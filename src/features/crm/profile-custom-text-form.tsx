"use client";

import { useActionState } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import { DateInput, Input, Textarea } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import type { ProfileCustomScalarKind } from "./profile-custom-scalar";
import { saveProfileCustomText, type CustomTextStatus } from "./profile-custom-text-action";

export function ProfileCustomTextForm({
  entity,
  id,
  fieldKey,
  label,
  required,
  value,
  kind,
  options,
  revision,
  currency,
}: {
  entity: "contact" | "company";
  id: string;
  fieldKey: string;
  label: string;
  required: boolean;
  value: string | null;
  kind: ProfileCustomScalarKind;
  options: string[];
  revision: string;
  currency: string;
}) {
  const t = useTranslations("profileCustomFields");
  const common = useTranslations("common");
  const [status, submit, pending] = useActionState<CustomTextStatus, FormData>(
    saveProfileCustomText.bind(null, entity, id, fieldKey, kind, revision, value),
    "",
  );
  const props = { name: "value", defaultValue: value ?? "", required, disabled: pending };
  const decimal = kind === "number" || kind === "currency";
  const control =
    kind === "boolean" || kind === "select" ? (
      <Select
        {...props}
        placeholder={t("unset")}
        options={
          kind === "boolean"
            ? [
                { value: "true", label: common("yes") },
                { value: "false", label: common("no") },
              ]
            : options.map((option) => ({ value: option, label: option }))
        }
      />
    ) : kind === "textarea" ? (
      <Textarea {...props} rows={3} maxLength={2000} />
    ) : kind === "date" ? (
      <DateInput {...props} min="0001-01-01" max="9999-12-31" />
    ) : (
      <Input
        {...props}
        type={kind === "email" ? "email" : kind === "url" ? "url" : kind === "phone" ? "tel" : "text"}
        inputMode={decimal ? "decimal" : undefined}
        dir={decimal || kind === "phone" || kind === "email" || kind === "url" ? "ltr" : undefined}
        maxLength={decimal ? 48 : kind === "email" ? 254 : kind === "phone" ? 31 : 2000}
      />
    );
  return (
    <form action={submit} className="space-y-2 border-b border-border py-3 last:border-0">
      <FormField label={kind === "currency" ? label + " (" + currency + ")" : label} required={required}>
        {control}
      </FormField>
      <Button type="submit" size="sm" loading={pending}>
        {t("saveText")}
      </Button>
      {status ? (
        <p role={status === "saved" || status === "unchanged" ? "status" : "alert"} className="text-xs">
          {t(status)}
        </p>
      ) : null}
    </form>
  );
}
