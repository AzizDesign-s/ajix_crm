"use client";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/overlay";
import { FormField } from "@/components/ui/form-field";
import { Select, type Option } from "@/components/ui/select";
import { useAction } from "@/hooks/use-action";
import { recycleLead } from "./recycle-action";
export function LeadRecycleControl({
  org,
  id,
  current,
  options,
  defaultId,
}: {
  org: string;
  id: string;
  current: string;
  options: Option[];
  defaultId?: string;
}) {
  const t = useTranslations("leadRecycle"),
    tc = useTranslations("common");
  const [target, setTarget] = useState(defaultId ?? options[0]?.value ?? "");
  const { run } = useAction();
  if (!options.length) return null;
  return (
    <ConfirmDialog
      title={t("title")}
      body={t("description")}
      confirmLabel={t("confirm")}
      cancelLabel={tc("cancel")}
      trigger={
        <Button variant="outline" size="sm">
          <RotateCcw aria-hidden />
          {t("title")}
        </Button>
      }
      onConfirm={() =>
        options.some((option) => option.value === target)
          ? run(() => recycleLead({ org, lead: id, expected: current, target, confirmed: true }))
          : false
      }
    >
      <FormField label={t("target")} required>
        <Select options={options} value={target} onChange={(event) => setTarget(event.target.value)} />
      </FormField>
    </ConfirmDialog>
  );
}
