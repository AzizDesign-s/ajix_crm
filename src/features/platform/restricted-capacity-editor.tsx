"use client";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { FormField } from "@/components/ui/form-field";
import { useAction } from "@/hooks/use-action";
import { prepareRestrictedCapacity } from "./restricted-capacity-action";
export function RestrictedCapacityEditor({
  subscription,
  version,
  license,
  quantity,
}: {
  subscription: string;
  version: string;
  license: "lite" | "billing";
  quantity: number | null;
}) {
  const t = useTranslations("restrictedCapacity");
  const [value, setValue] = useState(quantity === null ? "" : String(quantity));
  const [confirmed, setConfirmed] = useState(false);
  const { run, pending } = useAction();
  const max = license === "billing" ? 1 : 100000;
  const parsed = /^\d+$/.test(value) ? Number(value) : NaN;
  return (
    <form
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        void run(
          () =>
            prepareRestrictedCapacity({
              subscription,
              version,
              license,
              expected: quantity,
              quantity: parsed,
              confirmed,
            }),
          { onSuccess: () => setConfirmed(false) },
        );
      }}
    >
      <FormField label={t("quantity")} required>
        <Input type="number" min={0} max={max} step={1} value={value} onChange={(e) => setValue(e.target.value)} />
      </FormField>
      <label className="flex items-start gap-2 text-sm">
        <input type="checkbox" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} />
        {t("confirm")}
      </label>
      <Button
        size="sm"
        type="submit"
        loading={pending}
        disabled={!confirmed || !Number.isInteger(parsed) || parsed < 0 || parsed > max}
      >
        {t("prepare")}
      </Button>
    </form>
  );
}
