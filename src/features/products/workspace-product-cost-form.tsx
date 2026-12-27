"use client";

import { useActionState } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { saveWorkspaceProductCost } from "./workspace-product-cost-action";
import { productCostDisplay, type ProductCost, type ProductCostStatus } from "./workspace-product-cost-model";

export function WorkspaceProductCostForm({ id, record }: { id: string; record: ProductCost }) {
  const t = useTranslations("workspaceProductCost");
  const [state, submit, pending] = useActionState<ProductCostStatus, FormData>(
    saveWorkspaceProductCost.bind(null, id, record.productCurrency, record.revision),
    "",
  );
  return (
    <form action={submit} className="mt-3 max-w-sm space-y-3">
      <FormField label={t("amount", { currency: record.productCurrency })} hint={t("inputHint")} required>
        <Input
          name="unitCost"
          inputMode="decimal"
          dir="ltr"
          defaultValue={
            record.unitCost !== null && record.costCurrency === record.productCurrency
              ? productCostDisplay(record.unitCost, record.productCurrency)
              : ""
          }
          maxLength={16}
          disabled={pending}
        />
      </FormField>
      <Button type="submit" size="sm" loading={pending}>
        {t("save")}
      </Button>
      {state ? (
        <p className="text-sm" role={state === "saved" || state === "unchanged" ? "status" : "alert"}>
          {t(state)}
        </p>
      ) : null}
    </form>
  );
}
