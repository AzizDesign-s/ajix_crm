"use client";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { useAction } from "@/hooks/use-action";
import { setLeadOwnerCapacity } from "./owner-capacity-action";
export function LeadOwnerCapacityForm({
  candidates,
}: {
  candidates: { id: string; name: string; capacity: number | null }[];
}) {
  const t = useTranslations("leadOwnerCapacity");
  const [chosen, setChosen] = useState("");
  const { run, pending } = useAction();
  const row = candidates.find((entry) => entry.id === chosen);
  return (
    <form
      className="grid items-end gap-3 md:grid-cols-[1fr_1fr_auto]"
      onSubmit={(e) => {
        e.preventDefault();
        if (!row) return;
        const capacity = new FormData(e.currentTarget).get("capacity");
        void run(() => setLeadOwnerCapacity({ user: row.id, capacity }));
      }}
    >
      <FormField label={t("member")}>
        <Select
          value={chosen}
          placeholder={t("member")}
          disabled={pending}
          onChange={(e) => setChosen(e.target.value)}
          options={candidates.map((c) => ({ value: c.id, label: c.name }))}
        />
      </FormField>
      <FormField label={t("limit")}>
        <Input
          key={(row?.id ?? "") + ":" + String(row?.capacity)}
          name="capacity"
          dir="ltr"
          type="number"
          defaultValue={row?.capacity ?? ""}
          placeholder={t("unset")}
          min={1}
          max={500}
          step={1}
          disabled={!row || pending}
        />
      </FormField>
      <Button type="submit" size="sm" disabled={!row || pending}>
        {t("save")}
      </Button>
    </form>
  );
}
