import { getTranslations } from "next-intl/server";
import { z } from "zod";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { canWrite, type WorkspaceContext } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { LeadOwnerCapacityForm } from "./owner-capacity-form";
const candidates = z
  .array(z.object({ id: z.uuid(), name: z.string(), capacity: z.number().int().min(1).max(500).nullable() }))
  .max(100);
export async function LeadOwnerCapacitySettings({ ctx }: { ctx: WorkspaceContext }) {
  if (
    !ctx.role.is_superuser ||
    !canWrite(ctx, "settings.manage") ||
    !canWrite(ctx, "team.manage") ||
    !canWrite(ctx, "leads.assign")
  )
    return null;
  const t = await getTranslations("leadOwnerCapacity");
  const result = await (await createClient()).rpc("workspace_lead_owner_capacities", { p_org: ctx.organization.id });
  const rows = candidates.safeParse(result.data);
  return (
    <Card>
      <CardHeader title={t("title")} description={t("description")} />
      <CardBody>
        {result.error || !rows.success ? (
          <p role="status" className="text-sm text-muted">
            {t(result.error?.code === "42501" ? "mfa" : "error")}
          </p>
        ) : rows.data.length ? (
          <LeadOwnerCapacityForm candidates={rows.data} />
        ) : (
          <p className="text-sm text-muted">{t("empty")}</p>
        )}
      </CardBody>
    </Card>
  );
}
