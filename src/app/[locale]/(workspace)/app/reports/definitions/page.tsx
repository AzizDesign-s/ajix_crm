import { getTranslations } from "next-intl/server";
import { OptimusCreateFrame } from "@/components/platform/optimus-create-form";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { visibleMetricDefinitions } from "@/features/reports/metric-definitions";
import { requirePermission } from "@/lib/auth/workspace";

export async function generateMetadata() {
  const t = await getTranslations("metricDefinitions");
  return { title: t("title") };
}

export default async function MetricDefinitionsPage() {
  const ctx = await requirePermission("reports.read");
  const [t, names] = await Promise.all([getTranslations("metricDefinitions"), getTranslations()]);
  const groups = visibleMetricDefinitions(ctx);
  return (
    <OptimusCreateFrame title={t("title")} description={t("description")}>
      <div className="grid min-w-0 gap-4 xl:grid-cols-[13rem_minmax(0,1fr)]">
        <nav
          aria-label={t("title")}
          className="flex min-w-0 flex-wrap gap-1 self-start rounded-xl border border-border bg-surface p-2 shadow-xs xl:sticky xl:top-28 xl:flex-col"
        >
          {groups.map(({ group }) => (
            <a
              key={group}
              href={"#group-" + group}
              className="flex min-h-9 items-center rounded-md px-3 py-1.5 text-sm text-muted hover:bg-surface-muted hover:text-foreground"
            >
              {t(`group.${group}`)}
            </a>
          ))}
        </nav>
        <div className="min-w-0 space-y-4">
          <Card>
            <CardHeader title={t("rules.title")} />
            <CardBody>
              <ul className="list-disc space-y-1 ps-5 text-sm text-muted">
                <li>{t("rules.access")}</li>
                <li>{t("rules.period")}</li>
                <li>{t("rules.currency", { currency: ctx.organization.currency })}</li>
                <li>{t("rules.deleted")}</li>
              </ul>
            </CardBody>
          </Card>
          {groups.map(({ group, items }) => (
            <Card key={group} id={"group-" + group} className="scroll-mt-28">
              <CardHeader title={t(`group.${group}`)} />
              <dl className="divide-y divide-border">
                {items.map((item) => (
                  <div
                    key={item.id}
                    id={item.id}
                    className="scroll-mt-20 px-5 py-3 sm:grid sm:grid-cols-[14rem_minmax(0,1fr)] sm:gap-4"
                  >
                    <dt className="text-sm font-medium">{names(item.label as "reports.title")}</dt>
                    <dd className="mt-1 text-sm text-muted sm:mt-0">{t(item.text as "title")}</dd>
                  </div>
                ))}
              </dl>
            </Card>
          ))}
        </div>
      </div>
    </OptimusCreateFrame>
  );
}
