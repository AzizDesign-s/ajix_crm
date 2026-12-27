import "server-only";
import { getTranslations } from "next-intl/server";
import { z } from "zod";
import { Badge } from "@/components/ui/badge";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { can, type WorkspaceContext } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { LeadBranchForm } from "./lead-branch-form";

const branch = z.object({
  id: z.uuid(),
  name: z.string().min(2).max(120),
  code: z.string().regex(/^[A-Z0-9_-]{2,24}$/),
});
const result = z.object({
  current: branch.extend({ archived: z.boolean() }).nullable(),
  choices: z.array(branch).max(100),
  canEdit: z.boolean(),
  revision: z.number().int().nonnegative(),
  hasMore: z.boolean(),
});
export async function LeadBranchPanel({ ctx, id }: { ctx: WorkspaceContext; id: string }) {
  if (!can(ctx, "team.read")) return null;
  const [db, t] = await Promise.all([createClient(), getTranslations("leadBranch")]);
  const { data, error } = await db.rpc("workspace_lead_branch", { p_org: ctx.organization.id, p_lead: id });
  if (!error && data === null) return null;
  const parsed = result.safeParse(data);
  return (
    <Card>
      <CardHeader title={t("title")} description={t("description")} />
      <CardBody className="space-y-3">
        {error || !parsed.success ? (
          <p role="status" className="text-sm text-muted">
            {t("loadUnavailable")}
          </p>
        ) : (
          <>
            {parsed.data.current ? (
              <p className="flex flex-wrap items-center gap-2 text-sm">
                <bdi>{parsed.data.current.name}</bdi> <Badge>{parsed.data.current.code}</Badge>
                {parsed.data.current.archived ? <Badge>{t("archived")}</Badge> : null}
              </p>
            ) : (
              <p className="text-sm text-muted">{t("none")}</p>
            )}
            {parsed.data.canEdit ? (
              <LeadBranchForm key={parsed.data.revision} org={ctx.organization.id} lead={id} {...parsed.data} />
            ) : null}
          </>
        )}
      </CardBody>
    </Card>
  );
}
