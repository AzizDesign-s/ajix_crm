import { WorkspacePublishedHelp } from "@/features/support/workspace-published-help";
import { first, type SearchParams } from "@/lib/list-params";
import {
  ArrowRight,
  Bug,
  Building2,
  CalendarDays,
  ChartColumn,
  Compass,
  Contact,
  CreditCard,
  FileText,
  KanbanSquare,
  Lightbulb,
  ListTodo,
  Megaphone,
  MessageCircle,
  Package,
  ShieldCheck,
  Target,
  UserRound,
  Users,
  Workflow,
  type LucideIcon,
} from "lucide-react";
import { getTranslations } from "next-intl/server";
import { buttonClass } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { PageHeader, SectionHeader } from "@/components/ui/page-header";
import { WorkspaceHelpTopics } from "@/features/support/workspace-help-topics";
import { helpGuideSections, workspaceHelpGuides, type HelpGuideId } from "@/features/support/workspace-help-guides";
import { Link } from "@/i18n/navigation";
import { getWorkspace } from "@/lib/auth/workspace";

const icons: Record<HelpGuideId, LucideIcon> = {
  gettingStarted: Compass,
  profile: UserRound,
  support: MessageCircle,
  leads: Target,
  contacts: Contact,
  companies: Building2,
  deals: KanbanSquare,
  quotations: FileText,
  products: Package,
  activities: ListTodo,
  calendar: CalendarDays,
  marketing: Megaphone,
  automation: Workflow,
  reports: ChartColumn,
  employees: Users,
  roles: ShieldCheck,
  subscription: CreditCard,
};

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
  const guides = new Map(workspaceHelpGuides(ctx).map((guide) => [guide.id, guide]));
  return (
    <div className="space-y-8">
      <PageHeader
        hero

        title={t("title")}
        description={t("description")}
        actions={
          <Link href="/app/support" className={buttonClass("primary")}>
            <MessageCircle aria-hidden />
            {t("contact")}
          </Link>
        }
      />
      {helpGuideSections.map((section) => {
        const rows = section.ids.flatMap((id) => guides.get(id) ?? []);
        if (!rows.length) return null;
        return (
          <section key={section.key}>
            <SectionHeader title={t(`sections.${section.key}`)} />
            <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {rows.map((guide) => {
                const Icon = icons[guide.id];
                return (
                  <li key={guide.id} className="min-w-0">
                    <Link
                      href={guide.href}
                      className="group flex h-full items-start gap-4 rounded-xl border border-border bg-surface p-5 transition-[border-color,box-shadow,translate] hover:-translate-y-0.5 hover:border-field hover:shadow-md motion-reduce:hover:translate-y-0"
                    >
                      <span
                        aria-hidden
                        className="grid size-10 shrink-0 place-items-center rounded-lg bg-primary-soft text-primary-soft-foreground [&_svg]:size-5"
                      >
                        <Icon />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-base leading-6 font-semibold">{t(`guides.${guide.id}.title`)}</span>
                        <span className="mt-1 block text-sm leading-relaxed text-muted">
                          {t(`guides.${guide.id}.body`)}
                        </span>
                      </span>
                      <ArrowRight
                        aria-hidden
                        className="mt-1 size-4 shrink-0 text-subtle transition-transform group-hover:translate-x-0.5 rtl:rotate-180 rtl:group-hover:-translate-x-0.5"
                      />
                    </Link>
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}
      <section>
        <SectionHeader title={t("sections.answers")} />
        <div className="gap-5 *:mb-5 *:break-inside-avoid xl:columns-2">
          <WorkspaceHelpTopics ctx={ctx} />
        </div>
      </section>
      <WorkspacePublishedHelp
        organization={ctx.organization.id}
        locale={locale}
        page={page}
        article={first(query.article)}
      />
      {ctx.accessLevel === "write" ? (
        <Card className="flex flex-wrap items-center justify-between gap-4 p-5">
          <div className="min-w-0 flex-1 basis-64">
            <h2 className="text-base font-semibold">{feedback("title")}</h2>
            <p className="mt-0.5 text-sm text-muted">{feedback("description")}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            {(["feature_request", "bug"] as const).map((kind) => (
              <Link key={kind} href={`/app/support?category=${kind}&new=${kind}`} className={buttonClass("outline")}>
                {kind === "bug" ? <Bug aria-hidden /> : <Lightbulb aria-hidden />}
                {feedback(kind)}
              </Link>
            ))}
          </div>
        </Card>
      ) : null}
    </div>
  );
}
