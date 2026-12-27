import { productUpdatesCopy } from "@/features/support/workspace-product-updates-model";
import { WorkspacePublishedHelp } from "@/features/support/workspace-published-help";
import { first, type SearchParams } from "@/lib/list-params";
import { ArrowUpRight, BookOpen, MessageCircle } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { OptimusCreateFrame } from "@/components/platform/optimus-create-form";
import { buttonClass } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { WorkspaceHelpTopics } from "@/features/support/workspace-help-topics";
import { workspaceHelpGuides } from "@/features/support/workspace-help-guides";
import { Link } from "@/i18n/navigation";
import { getWorkspace } from "@/lib/auth/workspace";

export async function generateMetadata() {
  const t = await getTranslations("workspaceHelp");
  return { title: t("title") };
}

export default async function WorkspaceHelpPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<SearchParams>;
}) {
  const { locale } = await params;
  const query = await searchParams;
  const requestedPage = Number(first(query.page));
  const page = Number.isSafeInteger(requestedPage) && requestedPage >= 1 && requestedPage <= 10000 ? requestedPage : 1;
  const ctx = await getWorkspace();
  const t = await getTranslations("workspaceHelp");
  const feedback = await getTranslations("workspaceFeedback");
  return (
    <OptimusCreateFrame
      title={t("title")}
      icon={<BookOpen />}
      description={t("description")}
      actions={
        <div className="flex flex-wrap gap-2">
          <Link href="/app/help/updates" className={buttonClass("outline", "sm")}>
            {productUpdatesCopy(locale).title}
          </Link>
          <Link href="/app/support" className={buttonClass("primary", "sm")}>
            <MessageCircle aria-hidden />
            {t("contact")}
          </Link>
        </div>
      }
    >
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {workspaceHelpGuides(ctx).map((guide) => (
          <Card key={guide.id}>
            <CardHeader title={t(`guides.${guide.id}.title`)} />
            <CardBody className="space-y-4">
              <p className="text-sm leading-relaxed text-muted">{t(`guides.${guide.id}.body`)}</p>
              <Link href={guide.href} className={buttonClass("outline", "sm")}>
                {t("open", { name: t(`guides.${guide.id}.title`) })}
                <ArrowUpRight aria-hidden />
              </Link>
            </CardBody>
          </Card>
        ))}
      </div>
      <WorkspaceHelpTopics ctx={ctx} />
      {ctx.accessLevel === "write" ? (
        <Card>
          <CardHeader title={feedback("title")} description={feedback("description")} />
          <CardBody className="flex flex-wrap gap-2">
            {(["feature_request", "bug"] as const).map((kind) => (
              <Link
                key={kind}
                href={`/app/support?category=${kind}&new=${kind}`}
                className={buttonClass("outline", "sm")}
              >
                {feedback(kind)}
              </Link>
            ))}
          </CardBody>
        </Card>
      ) : null}
      <WorkspacePublishedHelp
        organization={ctx.organization.id}
        locale={locale}
        page={page}
        article={first(query.article)}
      />
    </OptimusCreateFrame>
  );
}
