import "server-only";
import { getTranslations } from "next-intl/server";
import { z } from "zod";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import type { WorkspaceContext } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { DirectoryTagControls } from "./workspace-directory-tags-controls";

const tags = z.array(z.object({ id: z.uuid(), name: z.string().min(1).max(100) })).max(101);
const description = z.object({ assigned: tags, choices: tags, canEdit: z.boolean() });

export async function WorkspaceDirectoryTags({
  ctx,
  entity,
  id,
}: {
  ctx: WorkspaceContext;
  entity: "contact" | "company";
  id: string;
}) {
  const [db, t] = await Promise.all([createClient(), getTranslations("directoryTags")]);
  const { data, error } = await db.rpc("workspace_directory_tags", {
    p_org: ctx.organization.id,
    p_entity: entity,
    p_id: id,
  });
  if (!error && data === null) return null;
  const parsed = description.safeParse(data);
  return (
    <Card>
      <CardHeader title={t("title")} description={t("description")} />
      <CardBody>
        {error || !parsed.success ? (
          <p className="text-sm text-danger" role="alert">
            {t("unavailable")}
          </p>
        ) : (
          <DirectoryTagControls entity={entity} id={id} {...parsed.data} />
        )}
      </CardBody>
    </Card>
  );
}
