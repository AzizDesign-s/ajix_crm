"use client";
import { useActionState } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import { Input, Textarea } from "@/components/ui/input";
import { updateWorkspaceProjection } from "./workspace-safe-edit-action";
import type { DirectoryEntity } from "./workspace-safe-directory-model";
import type { editableProjectedFields } from "./workspace-safe-edit-model";

export function WorkspaceSafeEdit({
  entity,
  id,
  fields,
}: {
  entity: DirectoryEntity;
  id: string;
  fields: ReturnType<typeof editableProjectedFields>;
}) {
  const t = useTranslations("workspaceSafeDirectory");
  const [status, submit, pending] = useActionState(updateWorkspaceProjection.bind(null, entity, id), "");
  return (
    <details className="rounded-lg border border-border">
      <summary className="cursor-pointer px-4 py-3 text-sm font-semibold">{t("edit")}</summary>
      <form action={submit} className="space-y-4 border-t border-border p-4">
        <fieldset disabled={pending} className="grid min-w-0 gap-3 sm:grid-cols-2">
          {fields.map(({ key, value, maxLength, required }) => (
            <FormField key={key} label={t("fields." + key)} required={required}>
              {key === "description" ? (
                <Textarea name={key} maxLength={maxLength} defaultValue={value} />
              ) : (
                <Input
                  name={key}
                  type={key === "email" ? "email" : key === "phone" ? "tel" : "text"}
                  maxLength={maxLength}
                  defaultValue={value}
                />
              )}
            </FormField>
          ))}
        </fieldset>
        <Button type="submit" size="sm" loading={pending}>
          {t("save")}
        </Button>
        {status === "saved" || status === "unchanged" ? (
          <p role="status" className="text-sm">
            {t(status)}
          </p>
        ) : null}
        {status === "invalid" || status === "failed" ? (
          <p role="alert" className="text-sm text-danger">
            {t(status)}
          </p>
        ) : null}
      </form>
    </details>
  );
}
