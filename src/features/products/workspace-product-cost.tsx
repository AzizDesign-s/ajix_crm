import "server-only";

import { getTranslations } from "next-intl/server";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import type { WorkspaceContext } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { mayReadProductCost } from "./workspace-product-cost-permissions";
import { WorkspaceProductCostForm } from "./workspace-product-cost-form";
import { productCost, productCostDisplay } from "./workspace-product-cost-model";

export async function WorkspaceProductCost({ id, ctx }: { id: string; ctx: WorkspaceContext }) {
  if (!mayReadProductCost(ctx)) return null;
  const [db, t] = await Promise.all([createClient(), getTranslations("workspaceProductCost")]);
  const { data, error } = await db.rpc("workspace_product_cost", { p_org: ctx.organization.id, p_product: id });
  if (!error && data == null) return null;
  const result = productCost.safeParse(data);
  const record = result.success && !error ? result.data : null;
  return (
    <Card>
      <CardHeader title={t("title")} description={t("description")} />
      <CardBody>
        {!record ? (
          <p role="alert" className="text-sm text-danger">
            {t("failed")}
          </p>
        ) : (
          <>
            <p className="text-sm font-medium">
              {record.unitCost === null ? (
                t("notSet")
              ) : (
                <bdi>
                  {productCostDisplay(record.unitCost, record.costCurrency ?? record.productCurrency)}{" "}
                  {record.costCurrency}
                </bdi>
              )}
            </p>
            {record.costCurrency && record.costCurrency !== record.productCurrency ? (
              <p className="text-warning-text mt-2 text-sm">
                {t("currencyChanged", { currency: record.productCurrency })}
              </p>
            ) : null}
            {record.canEdit ? (
              <WorkspaceProductCostForm key={record.revision ?? record.productCurrency} id={id} record={record} />
            ) : (
              <p className="mt-2 text-xs text-muted">{t("readOnly")}</p>
            )}
          </>
        )}
      </CardBody>
    </Card>
  );
}
