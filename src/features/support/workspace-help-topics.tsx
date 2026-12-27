import { getTranslations } from "next-intl/server";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Accordion } from "@/components/ui/overlay";
import { Link } from "@/i18n/navigation";
import type { WorkspaceContext } from "@/lib/permissions";
import { helpTopicGroups, workspaceHelpTopics } from "./workspace-help-topics-model";

export async function WorkspaceHelpTopics({ ctx }: { ctx: WorkspaceContext }) {
  const t = await getTranslations("helpTopics");
  return helpTopicGroups.map((group) => {
    const rows = workspaceHelpTopics(ctx, group);
    if (!rows.length) return null;
    return (
      <Card key={group} id={"help-" + group}>
        <CardHeader title={t(`${group}.title`)} />
        <CardBody>
          <Accordion
            items={rows.map((row) => ({
              value: row.id,
              title: t(`${group}.${row.id}.q` as "faq.cannotSee.q"),
              content: (
                <div className="space-y-2">
                  <p className="leading-relaxed whitespace-pre-line">
                    {t(`${group}.${row.id}.a` as "faq.cannotSee.a")}
                  </p>
                  {row.href ? (
                    <Link href={row.href} className="inline-block text-primary hover:underline">
                      {t("openPage")}
                    </Link>
                  ) : null}
                </div>
              ),
            }))}
          />
        </CardBody>
      </Card>
    );
  });
}
