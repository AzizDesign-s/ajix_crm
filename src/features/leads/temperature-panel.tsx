import { getTranslations } from "next-intl/server";
import { z } from "zod";
import { Card, CardHeader, CardBody } from "@/components/ui/card";
import { createClient } from "@/lib/supabase/server";
import { fieldAccess, type WorkspaceContext } from "@/lib/permissions";
import { LeadTemperatureForm } from "./temperature-form";
const dataModel = z.object({
  temperature: z.enum(["cold", "warm", "hot"]).nullable(),
  revision: z.string(),
  can_edit: z.boolean(),
});
export async function LeadTemperaturePanel({ ctx, id }: { ctx: WorkspaceContext; id: string }) {
  if (fieldAccess(ctx, "lead", "temperature") === "hidden") return null;
  const t = await getTranslations("leadTemperature");
  const response = await (
    await createClient()
  ).rpc("workspace_lead_temperature", { p_org: ctx.organization.id, p_lead: id });
  if (response.error?.code === "42501") return null;
  const data = dataModel.safeParse(response.data);
  return (
    <Card>
      <CardHeader title={t("title")} description={t("description")} />
      <CardBody>
        {!data.success || response.error ? (
          <p className="text-sm text-muted">{t("unavailable")}</p>
        ) : data.data.can_edit ? (
          <LeadTemperatureForm
            key={data.data.revision}
            lead={id}
            revision={data.data.revision}
            current={data.data.temperature}
          />
        ) : (
          <p>{t(data.data.temperature ?? "unset")}</p>
        )}
      </CardBody>
    </Card>
  );
}
