import { PlatformHelpEditor, PlatformHelpLifecycleControls } from "@/features/platform/platform-help-editor";
import { platformHelpArticles } from "@/features/platform/platform-help-editor-model";
import { getAccessSummary } from "@/lib/auth/session";
import { canPlatform } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { buttonClass } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { EmptyState, ErrorState } from "@/components/ui/feedback";
import { PageHeader } from "@/components/ui/page-header";
import { platformHelpGuides } from "@/features/platform/platform-help-model";
import { Link } from "@/i18n/navigation";
import { requirePlatform } from "@/lib/auth/platform";

function copy(locale: string) {
  return locale === "ar"
    ? {
        title: "مركز المساعدة",
        info: "أدلة ثابتة للقراءة فقط توضّح إجراءات الإدارة الحالية.",
        empty: "لا توجد أدلة مرتبطة بصلاحياتك الحالية.",
        open: "فتح الصفحة",
      }
    : {
        title: "Help Center",
        info: "Read-only guides for current Super Admin workflows.",
        empty: "No guides match your current permissions.",
        open: "Open page",
      };
}

type Props = { params: Promise<{ locale: string }> };
export async function generateMetadata({ params }: Props) {
  return { title: copy((await params).locale).title };
}
export default async function PlatformHelpPage({ params }: Props) {
  const access = await requirePlatform();
  const { locale } = await params;
  const c = copy(locale);
  const guides = platformHelpGuides(access, locale);
  const ar = locale === "ar";
  const summary = await getAccessSummary();
  const canEdit = summary?.aal === "aal2" && canPlatform(access, "settings.manage");
  const response = await (await createClient()).rpc("platform_help_listing");
  const parsed = platformHelpArticles.safeParse(response.data);
  const articles = !response.error && parsed.success ? parsed.data : null;
  return (
    <>
      <PageHeader title={c.title} description={c.info} />
      <Card>
        <CardHeader title={ar ? "مقالات المنصة الداخلية" : "Internal platform articles"} />
        <CardBody className="space-y-3">
          {!articles ? (
            <ErrorState title={ar ? "المقالات غير متاحة حاليًا." : "Editorial articles are currently unavailable."} />
          ) : (
            <>
              {canEdit ? <PlatformHelpEditor locale={locale} /> : null}
              {!articles.length ? (
                <p className="text-sm text-muted">{ar ? "لا توجد مقالات." : "No articles yet."}</p>
              ) : null}
              {articles.map((article) => (
                <section key={article.id} className="space-y-2 border-t border-border pt-3">
                  <h2 className="font-semibold break-words">{ar ? article.title_ar : article.title_en}</h2>
                  {!article.published_at ? <p className="text-xs text-muted">{ar ? "مسودة" : "Draft"}</p> : null}
                  <p className="text-sm break-words whitespace-pre-wrap">{ar ? article.body_ar : article.body_en}</p>
                  {article.archived_at ? <p className="text-xs text-muted">{ar ? "مؤرشف" : "Archived"}</p> : null}
                  {article.revises_id ? <p className="text-xs text-muted">{ar ? "نسخة مراجعة" : "Revision"}</p> : null}
                  {canEdit && article.published_at && article.archived_at !== undefined ? (
                    <PlatformHelpLifecycleControls
                      locale={locale}
                      id={article.id}
                      archived={Boolean(article.archived_at)}
                      revisionExists={articles.some((candidate) => candidate.revises_id === article.id)}
                    />
                  ) : null}
                  {canEdit && !article.published_at ? <PlatformHelpEditor locale={locale} draft={article} /> : null}
                </section>
              ))}
            </>
          )}
        </CardBody>
      </Card>
      {guides.length ? (
        <div className="grid gap-4 lg:grid-cols-2">
          {guides.map((guide) => (
            <Card key={guide.id}>
              <CardHeader title={guide.title} />
              <CardBody className="space-y-3">
                <p className="text-sm text-muted">{guide.body}</p>
                <Link
                  href={guide.href}
                  className={buttonClass("outline", "sm")}
                  aria-label={c.open + ": " + guide.title}
                >
                  {c.open}
                </Link>
              </CardBody>
            </Card>
          ))}
        </div>
      ) : (
        <Card>
          <EmptyState title={c.empty} />
        </Card>
      )}
    </>
  );
}
