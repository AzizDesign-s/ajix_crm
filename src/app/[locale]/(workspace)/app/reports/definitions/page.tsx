import { BookOpen } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { OptimusCreateFrame } from "@/components/platform/optimus-create-form";
import { buttonClass } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { visibleMetricDefinitions } from "@/features/reports/metric-definitions";
import { Link } from "@/i18n/navigation";
import { requirePermission } from "@/lib/auth/workspace";

export async function generateMetadata() {
  const t = await getTranslations("metricDefinitions");
  return { title: t("title") };
}

export default async function MetricDefinitionsPage() {
  const ctx = await requirePermission("reports.read");
  const [t, names] = await Promise.all([getTranslations("metricDefinitions"), getTranslations()]);
  return (
    <OptimusCreateFrame
      title={t("title")}
      description={t("description")}
      icon={<BookOpen />}
      actions={
        <Link href="/app/reports" className={buttonClass("outline", "sm")}>
          {t("back")}
        </Link>
      }
    >
      <div className="space-y-4">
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
        {visibleMetricDefinitions(ctx).map(({ group, items }) => (
          <Card key={group}>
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
    </OptimusCreateFrame>
  );
}
