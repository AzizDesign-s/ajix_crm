"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import { ConfirmDialog } from "@/components/ui/overlay";
import { Select } from "@/components/ui/select";
import { useAction } from "@/hooks/use-action";
import { saveSecurityPolicy } from "./security-policy-action";
import { noticeDays, twoFactorRules } from "./security-policy-model";

type Rule = (typeof twoFactorRules)[number];

export function SecurityPolicyForm({
  current,
  waiting,
}: {
  current: Rule;
  waiting: { administrators: number; everyone: number };
}) {
  const t = useTranslations("securityPolicy");
  const tc = useTranslations("common");
  const { run, pending } = useAction();
  const [rule, setRule] = useState<Rule>(current);
  const [days, setDays] = useState("7");
  return (
    <div className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <FormField label={t("rule")}>
          <Select
            value={rule}
            options={twoFactorRules.map((value) => ({ value, label: t(`rules.${value}`) }))}
            onChange={(event) => setRule(event.target.value as Rule)}
          />
        </FormField>
        {rule !== "optional" ? (
          <FormField label={t("starts")}>
            <Select
              value={days}
              options={noticeDays.map((value) => ({
                value: String(value),
                label: value ? t("inDays", { count: value }) : t("now"),
              }))}
              onChange={(event) => setDays(event.target.value)}
            />
          </FormField>
        ) : null}
      </div>
      {rule !== "optional" ? <p className="text-xs text-muted">{t("waiting", { count: waiting[rule] })}</p> : null}
      <ConfirmDialog
        title={t("confirmTitle")}
        body={t(rule === "optional" ? "confirmOptional" : "confirmRequired")}
        confirmLabel={tc("save")}
        cancelLabel={tc("cancel")}
        trigger={
          <Button size="sm" loading={pending} disabled={rule === "optional" && current === "optional"}>
            {tc("save")}
          </Button>
        }
        onConfirm={() =>
          run(
            async () => {
              const result = await saveSecurityPolicy({
                twoFactor: rule,
                days: rule === "optional" ? null : Number(days),
              });
              return result.ok ? result : { ...result, error: t("failed") };
            },
            { successMessage: t("saved") },
          )
        }
      />
    </div>
  );
}
