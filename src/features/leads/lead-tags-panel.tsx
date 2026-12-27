import "server-only";
import { getTranslations } from "next-intl/server";
import { z } from "zod";
import { Badge } from "@/components/ui/badge";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { fieldAccess, type WorkspaceContext } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";

const tagList = z.array(z.object({ id: z.uuid(), name: z.string().min(1).max(50) })).max(101);

/** Read-only projection of actually assigned Lead tags, including automation effects. */
export async function LeadTagsPanel({ ctx, id }: { ctx: WorkspaceContext; id: string }) {
  if (fieldAccess(ctx, "lead", "tags") === "hidden" || fieldAccess(ctx, "lead", "id") === "hidden") return null;
  const [db, t] = await Promise.all([createClient(), getTranslations("directoryTags")]);
  const { data, error } = await db.rpc("workspace_lead_tag_list", { p_org: ctx.organization.id, p_lead: id });
  if (!error && data === null) return null;
  const parsed = tagList.safeParse(data);
  return (
    <Card>
      <CardHeader title={t("title")} />
      <CardBody className="space-y-2">
        {error || !parsed.success ? (
          <p role="alert" className="text-sm text-danger">
            {t("unavailable")}
          </p>
        ) : parsed.data.length ? (
          <>
            <ul className="flex flex-wrap gap-2">
              {parsed.data.slice(0, 100).map((tag) => (
                <li key={tag.id} className="max-w-full">
                  <Badge>
                    <bdi className="break-all">{tag.name}</bdi>
                  </Badge>
                </li>
              ))}
            </ul>
            {parsed.data.length > 100 ? <p className="text-xs text-muted">{t("bounded")}</p> : null}
          </>
        ) : (
          <p className="text-sm text-muted">{t("empty")}</p>
        )}
      </CardBody>
    </Card>
  );
}
