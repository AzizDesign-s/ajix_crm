"use client";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { useAction } from "@/hooks/use-action";
import { setLeadTemperature } from "./temperature-action";
export function LeadTemperatureForm({
  lead,
  revision,
  current,
}: {
  lead: string;
  revision: string;
  current: string | null;
}) {
  const t = useTranslations("leadTemperature");
  const { run, pending } = useAction();
  return (
    <form
      className="flex flex-wrap gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        const value = new FormData(e.currentTarget).get("temperature");
        void run(() => setLeadTemperature({ lead, revision, temperature: value === "" ? null : value }));
      }}
    >
      <Select
        aria-label={t("title")}
        name="temperature"
        className="w-40"
        defaultValue={current ?? ""}
        disabled={pending}
        options={(["", "cold", "warm", "hot"] as const).map((v) => ({ value: v, label: t(v || "unset") }))}
      />
      <Button type="submit" variant="outline" disabled={pending}>
        {t("save")}
      </Button>
    </form>
  );
}
