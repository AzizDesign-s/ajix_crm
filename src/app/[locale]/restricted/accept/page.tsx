import { Card, CardBody } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { buttonClass } from "@/components/ui/button";
import { getAccessSummary } from "@/lib/auth/session";
import { Link } from "@/i18n/navigation";
import { RestrictedLinkAcceptForm } from "@/features/restricted/link-accept-form";

export const metadata = { robots: { index: false, follow: false } };

export default async function RestrictedInviteAcceptPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const t = (en: string, ar: string) => (locale === "ar" ? ar : en);
  const session = await getAccessSummary();
  const ready = session?.aal === "aal2";
  return (
    <main className="mx-auto max-w-md p-4 sm:p-6">
      <PageHeader
        title={t("Accept a restricted workspace invitation", "قبول دعوة لمساحة عمل مقيدة")}
        description={t(
          "This invitation is only for an existing, confirmed account. Sign in with the invited email address.",
          "هذه الدعوة مخصصة لحساب حالي مؤكد. سجل الدخول بالبريد الإلكتروني المدعو.",
        )}
      />
      <Card>
        <CardBody>
          {ready ? (
            <RestrictedLinkAcceptForm locale={locale} />
          ) : (
            <div className="space-y-3">
              <p className="text-sm text-muted">
                {t(
                  "Sign in, complete two-factor verification, then reopen the original invitation link or paste its code here.",
                  "سجل الدخول وأكمل التحقق بخطوتين، ثم أعد فتح رابط الدعوة الأصلي أو ألصق رمزه هنا.",
                )}
              </p>
              <Link
                className={buttonClass()}
                href={session ? "/mfa?next=%2Frestricted%2Faccept" : "/login?next=%2Frestricted%2Faccept"}
              >
                {session ? t("Verify two-factor authentication", "التحقق بخطوتين") : t("Sign in", "تسجيل الدخول")}
              </Link>
            </div>
          )}
        </CardBody>
      </Card>
    </main>
  );
}
