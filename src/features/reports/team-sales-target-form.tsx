"use client";
import { useTranslations } from "next-intl";
import { useAction } from "@/hooks/use-action";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { SalesTargetUnit } from "./sales-target-unit";
import { saveTeamSalesTarget } from "./team-sales-target-action";
export function TeamSalesTargetForm({
  team,
  month,
  currency,
  current,
  kind = "team",
}: {
  team: string;
  month: string;
  currency: string;
  current: string | null;
  kind?: SalesTargetUnit;
}) {
  const t = useTranslations(`${kind}SalesTargets`);
  const { run, pending } = useAction();
  return (
    <form
      className="mt-2 flex flex-wrap items-center gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        const amount = new FormData(e.currentTarget).get("amount");
        void run(() => saveTeamSalesTarget({ team, month, currency, amount, kind }));
      }}
    >
      <Input
        aria-label={t("target") + " (" + currency + ")"}
        className="w-44"
        dir="ltr"
        name="amount"
        key={current ?? "unset"}
        defaultValue={current ?? ""}
        maxLength={15}
        inputMode="decimal"
        required
      />
      <Button size="sm" variant="outline" type="submit" loading={pending}>
        {t("save")}
      </Button>
    </form>
  );
}
