import { z } from "zod";
import { Badge } from "@/components/ui/badge";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { createClient } from "@/lib/supabase/server";
import { formatDateTime } from "@/lib/utils";
const records = z.object({
  records: z
    .array(z.object({ created_at: z.iso.datetime({ offset: true }).nullable(), current: z.boolean() }))
    .min(1)
    .max(10),
});
export async function AccountSessionRecords({ locale }: { locale: string }) {
  const t = (en: string, ar: string) => (locale === "ar" ? ar : en);
  const db = await createClient();
  const result = await db.rpc("read_my_account_session_records");
  const data = records.safeParse(result.data);
  const rows =
    !result.error && data.success && data.data.records.filter((r) => r.current).length === 1 ? data.data.records : null;
  return (
    <Card>
      <CardHeader
        title={t("Recent account session records", "سجلات جلسات الحساب الأخيرة")}
        description={t(
          "Up to 10 recent session records for your account across all workspaces.",
          "حتى 10 سجلات حديثة لجلسات حسابك عبر جميع مساحات العمل.",
        )}
      />
      <CardBody className="space-y-3">
        {!rows ? (
          <p role="status" className="text-sm text-muted">
            {t(
              "Session records are unavailable. Your current sign-in assurance is shown separately.",
              "سجلات الجلسات غير متاحة. يظهر مستوى التحقق لجلسة تسجيل الدخول الحالية بشكل منفصل.",
            )}
          </p>
        ) : (
          <>
            <ul className="divide-y divide-border">
              {rows.map((row, index) => (
                <li key={index} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                  <span>
                    {t("Started:", "بدأت:")}{" "}
                    {row.created_at ? (
                      <time dateTime={row.created_at}>{formatDateTime(row.created_at, locale, "UTC")} UTC</time>
                    ) : (
                      t("Not recorded", "غير مسجل")
                    )}
                  </span>
                  {row.current ? <Badge tone="green">{t("Current session", "الجلسة الحالية")}</Badge> : null}
                </li>
              ))}
            </ul>
            <p className="text-sm text-muted">
              {t(
                "A record does not mean the session is still active. This view shows no devices or IP addresses and cannot sign out sessions.",
                "وجود سجل لا يعني أن الجلسة ما زالت نشطة. لا يعرض هذا القسم الأجهزة أو عناوين IP ولا يسجل الخروج من الجلسات.",
              )}
            </p>
          </>
        )}
      </CardBody>
    </Card>
  );
}
