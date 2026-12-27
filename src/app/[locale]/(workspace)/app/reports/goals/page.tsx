import { Target } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { OptimusCreateFrame } from "@/components/platform/optimus-create-form";
import { buttonClass } from "@/components/ui/button";
import { WorkspaceGoals, WorkspaceTargetAllocation } from "@/features/reports/workspace-goals";
import { Link } from "@/i18n/navigation";
import { requirePermission } from "@/lib/auth/workspace";

export async function generateMetadata() {
  const t = await getTranslations("workspaceGoals");
  return { title: t("title") };
}

export default async function GoalsPage({ params }: { params: Promise<{ locale: string }> }) {
  const ctx = await requirePermission("reports.read");
  const { locale } = await params;
  const t = await getTranslations("workspaceGoals");
  return (
    <OptimusCreateFrame
      title={t("title")}
      description={t("description")}
      icon={<Target />}
      actions={
        <Link href="/app/reports" className={buttonClass("outline", "sm")}>
          {t("back")}
        </Link>
      }
    >
      <div className="space-y-4">
        <WorkspaceGoals ctx={ctx} locale={locale} />
        <WorkspaceTargetAllocation org={ctx.organization.id} locale={locale} />
      </div>
    </OptimusCreateFrame>
  );
}
