"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import { ConfirmDialog } from "@/components/ui/overlay";
import { Select } from "@/components/ui/select";
import { useAction } from "@/hooks/use-action";
import { resetEmployeeTwoFactor } from "./account-support-actions";
import { identityChecks } from "./two-factor-reset-model";

export function TwoFactorResetControl({ member }: { member: string }) {
  const t = useTranslations("twoFactorRecovery");
  const tc = useTranslations("common");
  const { run } = useAction();
  const [identity, setIdentity] = useState<(typeof identityChecks)[number]>("in_person");
  const errors: Record<string, string> = { shared: t("shared"), none: t("none") };
  return (
    <ConfirmDialog
      title={t("resetTitle")}
      body={t("resetBody")}
      confirmLabel={t("reset")}
      cancelLabel={tc("cancel")}
      destructive
      trigger={
        <Button size="sm" variant="danger-outline">
          {t("reset")}
        </Button>
      }
      onConfirm={() =>
        run(
          async () => {
            const result = await resetEmployeeTwoFactor({ member, identity });
            return result.ok ? result : { ...result, error: errors[result.code ?? ""] ?? t("failed") };
          },
          { successMessage: t("resetDone") },
        )
      }
    >
      <FormField label={t("identity")} hint={t("identityHint")}>
        <Select
          value={identity}
          options={identityChecks.map((value) => ({ value, label: t(`checks.${value}`) }))}
          onChange={(event) => setIdentity(event.target.value as typeof identity)}
        />
      </FormField>
    </ConfirmDialog>
  );
}
