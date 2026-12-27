import { getTranslations } from "next-intl/server";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { DescriptionList } from "@/components/ui/page-header";
import { getWorkspace } from "@/lib/auth/workspace";
import { createClient } from "@/lib/supabase/server";
import { formatDate } from "@/lib/utils";
import { ownJob, ownJobFields } from "./own-job-model";

/** The signed-in person's own placement in this workspace. Read-only: administrators manage it from Team. */
export async function OwnJobCard({ locale }: { locale: string }) {
  const ctx = await getWorkspace();
  const t = await getTranslations("ownJob");
  const result = await (await createClient()).rpc("workspace_own_job", { p_org: ctx.organization.id });
  const job = ownJob.safeParse(result.error ? null : result.data);
  return (
    <Card>
      <CardHeader title={t("title", { organization: ctx.organization.name })} description={t("description")} />
      <CardBody>
        {!job.success ? (
          <p role="status" className="text-sm text-muted">
            {t("unavailable")}
          </p>
        ) : (
          <DescriptionList
            items={[
              ...ownJobFields.map((key) => ({ label: t(key), value: <bdi>{job.data[key] ?? t("notSet")}</bdi> })),
              { label: t("joined"), value: job.data.joined_at ? formatDate(job.data.joined_at, locale) : t("notSet") },
            ]}
          />
        )}
      </CardBody>
    </Card>
  );
}
