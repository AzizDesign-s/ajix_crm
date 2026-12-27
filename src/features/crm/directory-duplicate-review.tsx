import "server-only";
import { getTranslations } from "next-intl/server";
import { z } from "zod";
import { Badge } from "@/components/ui/badge";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Link } from "@/i18n/navigation";
import type { WorkspaceContext } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";

const matches = z
  .array(
    z.object({
      id: z.uuid(),
      label: z.string().nullish(),
      email: z.boolean(),
      phone: z.boolean(),
      name: z.boolean(),
      archived: z.boolean().nullish(),
    }),
  )
  .max(6);

export async function DirectoryDuplicateReview({
  ctx,
  entity,
  id,
}: {
  ctx: WorkspaceContext;
  entity: "contact" | "company";
  id: string;
}) {
  const [db, t, archive] = await Promise.all([
    createClient(),
    getTranslations("directoryDuplicateReview"),
    getTranslations(entity === "contact" ? "contactArchive" : "companyArchive"),
  ]);
  const { data, error } = await db.rpc("workspace_directory_duplicate_review", {
    p_org: ctx.organization.id,
    p_entity: entity,
    p_id: id,
  });
  if (!error && data === null) return null;
  const result = matches.safeParse(data);
  const path = entity === "contact" ? "/app/contacts/" : "/app/companies/";
  return (
    <Card>
      <CardHeader title={t("title")} description={t("description")} />
      <CardBody>
        {error || !result.success ? (
          <p role="alert" className="text-sm text-danger">
            {t("error")}
          </p>
        ) : !result.data.length ? (
          <p className="text-sm text-muted">{t("empty")}</p>
        ) : (
          <ul className="space-y-3">
            {result.data.slice(0, 5).map((row) => (
              <li
                key={row.id}
                className="flex min-w-0 flex-wrap items-center gap-2 border-b border-border pb-2 last:border-0 last:pb-0"
              >
                <Link href={path + row.id} className="min-w-0 text-sm break-words text-primary hover:underline">
                  <bdi>{row.label || t("view")}</bdi>
                </Link>
                {row.archived ? <Badge>{archive("archived")}</Badge> : null}
                {(["name", "email", "phone"] as const).map((reason) =>
                  row[reason] ? <Badge key={reason}>{t(reason)}</Badge> : null,
                )}
              </li>
            ))}
          </ul>
        )}
        {result.success && result.data.length > 5 ? <p className="pt-3 text-xs text-muted">{t("bounded")}</p> : null}
      </CardBody>
    </Card>
  );
}
