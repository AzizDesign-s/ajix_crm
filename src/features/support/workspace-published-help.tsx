import { z } from "zod";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { buttonClass } from "@/components/ui/button";
import { ErrorState } from "@/components/ui/feedback";
import { Link } from "@/i18n/navigation";
import { createClient } from "@/lib/supabase/server";
import { formatDate } from "@/lib/utils";

const title = z.object({ id: z.uuid(), title: z.string().min(1).max(140), published_at: z.string() }).strict();
const resultSchema = z
  .object({ titles: z.array(title).max(31), article: title.extend({ body: z.string().min(1).max(12000) }).nullable() })
  .strict();
export async function WorkspacePublishedHelp({
  organization,
  locale,
  article,
  page,
}: {
  organization: string;
  locale: string;
  article?: string;
  page: number;
}) {
  const t = (en: string, ar: string) => (locale === "ar" ? ar : en);
  const parsedId = z.uuid().safeParse(article);
  const db = await createClient();
  const result = await db.rpc("workspace_published_help", {
    p_org: organization,
    p_locale: locale === "ar" ? "ar" : "en",
    p_page: page,
    ...(parsedId.success ? { p_article: parsedId.data } : {}),
  });
  if (result.error?.code === "42501") return null;
  const parsed = resultSchema.safeParse(result.data);
  const titleText = t("Published help articles", "مقالات المساعدة المنشورة");
  return (
    <Card className="mt-4 min-w-0">
      <CardHeader title={titleText} />
      {result.error || !parsed.success ? (
        <ErrorState title={t("Help articles are currently unavailable.", "مقالات المساعدة غير متاحة حاليًا.")} />
      ) : (
        <CardBody className="space-y-4">
          {article ? (
            <div>
              {parsed.data.article ? (
                <article className="min-w-0 space-y-2">
                  <h3 className="text-lg font-semibold break-words">{parsed.data.article.title}</h3>
                  <time dateTime={parsed.data.article.published_at} className="text-xs text-muted">
                    {formatDate(parsed.data.article.published_at, locale)}
                  </time>
                  <p className="text-sm leading-relaxed break-words whitespace-pre-wrap">{parsed.data.article.body}</p>
                </article>
              ) : (
                <p className="text-sm text-muted">{t("This article is unavailable.", "هذا المقال غير متاح.")}</p>
              )}
              <Link className={buttonClass("outline", "sm", "mt-3")} href={"/app/help?page=" + page}>
                {t("Back to articles", "العودة إلى المقالات")}
              </Link>
            </div>
          ) : null}
          {!parsed.data.titles.length ? (
            <p className="text-sm text-muted">
              {t("No published articles on this page.", "لا توجد مقالات منشورة في هذه الصفحة.")}
            </p>
          ) : (
            <ul className="divide-y divide-border">
              {parsed.data.titles.slice(0, 30).map((row) => (
                <li key={row.id} className="py-2">
                  <Link
                    className="inline-block font-medium break-words hover:underline"
                    href={"/app/help?page=" + page + "&article=" + row.id}
                  >
                    {row.title}
                  </Link>
                </li>
              ))}
            </ul>
          )}
          {page > 1 || parsed.data.titles.length > 30 ? (
            <nav className="flex flex-wrap gap-2" aria-label={t("Article pages", "صفحات المقالات")}>
              {page > 1 ? (
                <Link className={buttonClass("outline", "sm")} href={"/app/help?page=" + (page - 1)}>
                  {t("Previous", "السابق")}
                </Link>
              ) : null}
              {page < 10000 && parsed.data.titles.length > 30 ? (
                <Link className={buttonClass("outline", "sm")} href={"/app/help?page=" + (page + 1)}>
                  {t("Next", "التالي")}
                </Link>
              ) : null}
            </nav>
          ) : null}
        </CardBody>
      )}
    </Card>
  );
}
