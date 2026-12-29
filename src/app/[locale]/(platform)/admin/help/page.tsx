import { HelpAudienceControl } from "@/features/platform/platform-help-audience-control";
import { ArrowRight, BookOpen, ChevronDown } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { EmptyState, ErrorState } from "@/components/ui/feedback";
import { PageHeader, LinkTabs } from "@/components/ui/page-header";
import { OptimusOverviewPanel } from "@/features/platform/optimus-commercial-ui";
import { PlatformHelpEditor, PlatformHelpLifecycleControls } from "@/features/platform/platform-help-editor";
import { platformHelpArticles } from "@/features/platform/platform-help-editor-model";
import { platformHelpGuides } from "@/features/platform/platform-help-model";
import { Link } from "@/i18n/navigation";
import { requirePlatform } from "@/lib/auth/platform";
import { getAccessSummary } from "@/lib/auth/session";
import { first, type SearchParams } from "@/lib/list-params";
import { canPlatform } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";

const path = "/admin/help";
function copy(locale: string) {
  return locale === "ar"
    ? {
        title: "مركز المساعدة",
        info: "إرشادات لاستخدام لوحة إدارة المنصة ومقالات لموظفي المنصة.",
        guides: "أدلة سريعة",
        articles: "المقالات التحريرية",
        empty: "لا توجد أدلة متاحة حسب صلاحياتك الحالية.",
        open: "فتح الصفحة",
        workflow: "كيف ننشر مقالًا؟",
        steps: [
          "اكتب واحفظ مسودة باللغتين الإنجليزية والعربية.",
          "أرسل النسخة للمراجعة من حساب مؤهل آخر.",
          "بعد اعتمادها، تحقق من الجمهور المحدد قبل نشر النسخة المحفوظة.",
        ],
        unavailable: "المقالات غير متاحة حاليًا.",
        noArticles: "لا توجد مقالات بعد.",
        published: "منشور",
        archived: "مؤرشف",
        revision: "نسخة منقحة",
        draft: "مسودة",
        submitted: "قيد المراجعة",
        changes_requested: "تعديلات مطلوبة",
        approved: "تمت الموافقة",
      }
    : {
        title: "Help Center",
        info: "Find quick instructions for Super Admin tasks and read internal help articles.",
        guides: "Quick guides",
        articles: "Editorial articles",
        empty: "No guides match your current permissions.",
        open: "Open page",
        workflow: "How to publish an article",
        steps: [
          "Write and save a draft in English and Arabic.",
          "Submit it for review. Another eligible editor can review it; you don’t assign a specific person here.",
          "After approval, check the selected audience before publishing the saved version.",
        ],
        unavailable: "Articles are currently unavailable.",
        noArticles: "No articles yet.",
        published: "Published",
        archived: "Archived",
        revision: "Revision",
        draft: "Draft",
        submitted: "In review",
        changes_requested: "Changes requested",
        approved: "Approved",
      };
}
type Props = { params: Promise<{ locale: string }>; searchParams: Promise<SearchParams> };
export async function generateMetadata({ params }: Pick<Props, "params">) {
  return { title: copy((await params).locale).title };
}
export default async function PlatformHelpPage({ params, searchParams }: Props) {
  const access = await requirePlatform();
  const { locale } = await params;
  const c = copy(locale);
  const ar = locale === "ar";
  const tab = first((await searchParams).tab) === "articles" ? "articles" : "guides";
  const guides = tab === "guides" ? platformHelpGuides(access, locale) : [];
  const summary = tab === "articles" ? await getAccessSummary() : null;
  const canEdit = summary?.aal === "aal2" && canPlatform(access, "settings.manage");
  const response = tab === "articles" ? await (await createClient()).rpc("platform_help_listing") : null;
  const parsed = response && !response.error ? platformHelpArticles.safeParse(response.data) : null;
  const articles = parsed?.success ? parsed.data : null;
  const revisedIds = new Set(articles?.map((article) => article.revises_id));

  return (
    <>
      <PageHeader title={c.title} description={c.info} />
      <LinkTabs
        active={tab}
        className="mb-4 min-w-0 flex-wrap gap-x-2 gap-y-1 overflow-visible sm:mb-5"
        itemClassName="min-h-11 min-w-0 max-w-full px-4 py-2.5 break-words whitespace-normal"
        tabs={[
          { key: "guides", label: c.guides, href: path },
          { key: "articles", label: c.articles, href: path + "?tab=articles" },
        ]}
      />
      {tab === "guides" ? (
        guides.length ? (
          <ul aria-label={c.guides} className="grid min-w-0 gap-4 md:grid-cols-2 xl:grid-cols-3">
            {guides.map((guide) => (
              <li key={guide.id} className="min-w-0">
                <Link
                  href={guide.href}
                  className="group flex h-full items-start gap-4 rounded-xl border border-border bg-surface p-5 transition-[border-color,box-shadow,translate] hover:-translate-y-0.5 hover:border-field hover:shadow-md motion-reduce:hover:translate-y-0"
                >
                  <span
                    aria-hidden
                    className="grid size-10 shrink-0 place-items-center rounded-lg bg-primary-soft text-primary-soft-foreground [&_svg]:size-5"
                  >
                    <BookOpen />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-base leading-6 font-semibold">{guide.title}</span>
                    <span className="mt-1 block text-sm leading-relaxed text-muted">{guide.body}</span>
                  </span>
                  <ArrowRight
                    aria-hidden
                    className="mt-1 size-4 shrink-0 text-subtle transition-transform group-hover:translate-x-0.5 rtl:rotate-180 rtl:group-hover:-translate-x-0.5"
                  />
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState title={c.empty} />
        )
      ) : !articles ? (
        <ErrorState title={c.unavailable} />
      ) : (
        <section aria-label={c.articles} className="grid min-w-0 gap-5 sm:gap-6">
          {canEdit ? (
            <div className="grid min-w-0 gap-4">
              <OptimusOverviewPanel icon={BookOpen} title={c.workflow}>
                <ol className="list-decimal space-y-1.5 ps-5 text-sm leading-relaxed text-muted">
                  {c.steps.map((step) => (
                    <li key={step}>{step}</li>
                  ))}
                </ol>
              </OptimusOverviewPanel>
              <PlatformHelpEditor locale={locale} />
            </div>
          ) : null}
          {!articles.length ? (
            <EmptyState title={c.noArticles} />
          ) : (
            <div className="grid min-w-0 gap-3">
              {articles.map((article) => {
                const state = article.archived_at
                  ? "archived"
                  : article.published_at
                    ? "published"
                    : (article.review_state ?? "draft");
                return (
                  <details key={article.id} className="group/help min-w-0 rounded-xl border border-border bg-surface">
                    <summary className="flex min-h-12 cursor-pointer list-none flex-wrap items-center gap-3 rounded-xl px-4 py-3 focus-visible:outline-2 focus-visible:outline-ring sm:px-5 [&::-webkit-details-marker]:hidden">
                      <ChevronDown
                        aria-hidden="true"
                        className="size-4 shrink-0 text-muted transition-transform group-open/help:rotate-180 motion-reduce:transition-none"
                      />
                      <span className="min-w-0 flex-1 text-sm font-semibold break-words">
                        {ar ? article.title_ar : article.title_en}
                      </span>
                      <span className="flex flex-wrap gap-1.5">
                        <Badge tone={state === "published" ? "green" : "slate"}>{c[state]}</Badge>
                        {article.revises_id ? <Badge>{c.revision}</Badge> : null}
                        <Badge>
                          {article.audience === "workspace"
                            ? ar
                              ? "لكل مساحات العملاء المؤهلة"
                              : "All eligible customer workspaces"
                            : ar
                              ? "للموظفين فقط"
                              : "Staff only"}
                        </Badge>
                      </span>
                    </summary>
                    <div className="grid min-w-0 gap-4 border-t border-border p-4 sm:p-5">
                      <p className="text-sm leading-relaxed break-words whitespace-pre-wrap">
                        {ar ? article.body_ar : article.body_en}
                      </p>
                      {canEdit && article.published_at && article.archived_at !== undefined ? (
                        <PlatformHelpLifecycleControls
                          locale={locale}
                          id={article.id}
                          archived={Boolean(article.archived_at)}
                          revisionExists={revisedIds.has(article.id)}
                        />
                      ) : null}
                      {canEdit && !article.published_at ? (
                        <>
                          <HelpAudienceControl
                            id={article.id}
                            locale={locale}
                            audience={article.audience ?? "internal"}
                          />
                          <PlatformHelpEditor locale={locale} draft={article} />
                        </>
                      ) : null}
                    </div>
                  </details>
                );
              })}
            </div>
          )}
        </section>
      )}
    </>
  );
}
