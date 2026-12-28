import "server-only";
import { getTranslations } from "next-intl/server";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Disclosure } from "@/components/ui/disclosure";
import { can, fieldAccess, type WorkspaceContext } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { dealCompetitorProjection } from "./deal-competitor-model";
import { DealCompetitorForm } from "./deal-competitor-form";
export async function DealCompetitorPanel({ ctx, id }: { ctx: WorkspaceContext; id: string }) {
  if (
    !can(ctx, "deals.read") ||
    fieldAccess(ctx, "deal", "competitors") === "hidden" ||
    fieldAccess(ctx, "deal", "id") === "hidden"
  )
    return null;
  const [db, t] = await Promise.all([createClient(), getTranslations("dealCompetitors")]);
  const result = await db.rpc("workspace_deal_competitors", { p_org: ctx.organization.id, p_deal: id });
  if (!result.error && result.data === null) return null;
  const parsed = dealCompetitorProjection.safeParse(result.data);
  return (
    <Card>
      <CardHeader title={t("title")} description={t("description")} />
      <CardBody className="space-y-3">
        {!parsed.success || result.error ? (
          <p role="status" className="text-sm text-muted">
            {t("unavailable")}
          </p>
        ) : (
          <>
            {parsed.data.names.length ? (
              <ul className="flex flex-wrap gap-2">
                {parsed.data.names.map((name) => (
                  <li key={name} className="rounded-md border border-border px-2 py-1 text-sm break-all">
                    <bdi>{name}</bdi>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted">{t("none")}</p>
            )}
            {parsed.data.editable ? (
              <Disclosure label={t("edit")} className="-ms-2">
                <DealCompetitorForm
                  key={parsed.data.revision}
                  org={ctx.organization.id}
                  id={id}
                  revision={parsed.data.revision}
                  names={parsed.data.names}
                />
              </Disclosure>
            ) : null}
          </>
        )}
      </CardBody>
    </Card>
  );
}
