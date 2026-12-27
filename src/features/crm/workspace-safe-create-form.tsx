"use client";
import { useTranslations } from "next-intl";
import { useRef } from "react";
import { useRouter } from "@/i18n/navigation";
import { Button } from "@/components/ui/button";
import { recordFormOutcome } from "@/components/forms/record-form-outcome";
import { FormField } from "@/components/ui/form-field";
import { fieldClass } from "@/components/ui/field-class";
import { Input } from "@/components/ui/input";
import { useAction } from "@/hooks/use-action";
import { createWorkspaceProjection } from "./workspace-safe-create-action";
import type { DirectoryEntity } from "./workspace-safe-directory-model";
import type { safeCreateFields } from "./workspace-safe-create-model";
export function WorkspaceSafeCreateForm({
  entity,
  fields,
  choices,
}: {
  entity: DirectoryEntity;
  fields: ReturnType<typeof safeCreateFields>;
  choices: { value: string; label: string }[];
}) {
  const t = useTranslations("workspaceSafeCreate");
  const common = useTranslations("common");
  const names = useTranslations("workspaceSafeDirectory");
  const router = useRouter();
  const { run, pending } = useAction();
  const submitting = useRef(false);
  const selector =
    entity === "leads" ? "status_id" : entity === "deals" ? "stage_choice" : entity === "products" ? "item_type" : null;
  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        const form = e.currentTarget;
        const submitter = (e.nativeEvent as SubmitEvent).submitter;
        const another = submitter instanceof HTMLButtonElement && submitter.value === "another";
        if (pending || submitting.current) return;
        submitting.current = true;
        const values = Object.fromEntries(new FormData(form));
        void run(() => createWorkspaceProjection(entity, values), {
          refresh: false,
          onSuccess: ({ id }) => {
            const outcome = recordFormOutcome({
              another,
              allowCreateAnother: true,
              id,
              redirectTo: "/app/" + entity + "/:id",
            });
            if (outcome.kind === "reset") {
              form.reset();
              router.refresh();
            } else if (outcome.kind === "navigate") router.push(outcome.href);
            else router.refresh();
          },
        }).finally(() => {
          submitting.current = false;
        });
      }}
    >
      {fields.map((f) => (
        <FormField key={f.key} label={names("fields." + f.key)} required={f.required}>
          <Input
            name={f.key}
            required={f.required}
            type={f.type}
            maxLength={f.type === "number" ? undefined : f.maxLength}
            min={f.type === "number" ? 0 : undefined}
            step={f.type === "number" ? "0.01" : undefined}
          />
        </FormField>
      ))}
      {selector && (
        <FormField label={t(selector)} required>
          <select className={fieldClass + " h-10"} name={selector} required defaultValue="">
            <option value="" disabled>
              {t("choose")}
            </option>
            {choices.map((c) => (
              <option key={c.value} value={c.value}>
                {c.label}
              </option>
            ))}
          </select>
        </FormField>
      )}
      <div className="flex flex-wrap gap-2">
        <Button
          type="submit"
          value="open"
          loading={pending}
          disabled={!fields.some((f) => f.required) || Boolean(selector && !choices.length)}
        >
          {common("create")}
        </Button>
        <Button
          type="submit"
          value="another"
          variant="outline"
          disabled={pending || !fields.some((f) => f.required) || Boolean(selector && !choices.length)}
        >
          {common("saveAndCreateAnother")}
        </Button>
      </div>
    </form>
  );
}
