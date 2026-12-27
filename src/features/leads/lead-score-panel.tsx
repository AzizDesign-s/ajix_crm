import "server-only";
import { getTranslations } from "next-intl/server";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { createClient } from "@/lib/supabase/server";
import { canWrite, fieldAccess, type WorkspaceContext } from "@/lib/permissions";
import { scoreRules, scorePreview } from "./lead-score-model";
import { LeadScoreRulesForm, LeadScoreApply } from "./lead-score-controls";
export async function LeadScoreSettings({ ctx }: { ctx: WorkspaceContext }) {
  const t = await getTranslations("leadScore");
  const { data, error } = await (
    await createClient()
  ).rpc("workspace_lead_score_rules", { p_org: ctx.organization.id });
  const parsed = scoreRules.safeParse(data);
  return (
    <Card>
      <CardHeader title={t("settingsTitle")} description={t("settingsDescription")} />
      <CardBody>
        {error || !parsed.success ? (
          <p className="text-sm text-muted">{t("unavailable")}</p>
        ) : (
          <LeadScoreRulesForm
            key={parsed.data.revision}
            org={ctx.organization.id}
            rules={parsed.data}
            canManage={canWrite(ctx, "settings.manage")}
          />
        )}
      </CardBody>
    </Card>
  );
}
export async function LeadScorePanel({ ctx, id }: { ctx: WorkspaceContext; id: string }) {
  if (fieldAccess(ctx, "lead", "score") === "hidden") return null;
  const { data, error } = await (
    await createClient()
  ).rpc("workspace_lead_score_preview", { p_org: ctx.organization.id, p_lead: id });
  const parsed = scorePreview.safeParse(data);
  if (!parsed.success || error || !parsed.data.configured) return null;
  const t = await getTranslations("leadScore"),
    { snapshot, can_edit } = parsed.data;
  return (
    <Card>
      <CardHeader title={t("previewTitle")} description={t("previewDescription")} />
      <CardBody className="space-y-3">
        <p className="text-sm">{t("current", { score: snapshot.current })}</p>
        <p className="text-lg font-semibold">{t("suggested", { score: snapshot.suggested })}</p>
        <ul className="space-y-2 text-sm">
          {snapshot.criteria.map((c) => (
            <li key={c.key} className="flex justify-between gap-2">
              <span>{t(c.key)}</span>
              <bdi>
                {c.earned}/{c.weight}
              </bdi>
            </li>
          ))}
        </ul>
        {can_edit && snapshot.current !== snapshot.suggested && (
          <LeadScoreApply
            key={snapshot.record_revision + ":" + snapshot.revision}
            org={ctx.organization.id}
            id={id}
            snapshot={snapshot}
          />
        )}
      </CardBody>
    </Card>
  );
}
