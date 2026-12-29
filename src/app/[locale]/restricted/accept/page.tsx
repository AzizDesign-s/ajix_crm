import { Card, CardBody } from "@/components/ui/card";
import { PublicFrame, PublicSplit } from "@/components/layouts/public-frame";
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
    <PublicFrame center width="narrow">
      <PublicSplit
        title={t("Accept a restricted workspace invitation", "قبول دعوة لمساحة عمل مقيدة")}
        body={t(
          "This invitation is only for an existing, confirmed account. Sign in with the invited email address.",
          "هذه الدعوة مخصصة لحساب حالي مؤكد. سجل الدخول بالبريد الإلكتروني المدعو.",
        )}
        steps={[
          session ? t("Signed in", "تم تسجيل الدخول") : t("Sign in", "تسجيل الدخول"),
          t("Verify two-factor authentication", "التحقق بخطوتين"),
          t("Accept the invitation", "قبول الدعوة"),
        ]}
        current={ready ? 2 : session ? 1 : 0}
      >
        <Card className="grid content-center">
          <CardBody className="p-6 sm:p-8">
            {ready ? (
              <RestrictedLinkAcceptForm locale={locale} />
            ) : (
              <div className="space-y-5">
                <p className="text-sm text-muted">
                  {t(
                    "Sign in, complete two-factor verification, then reopen the original invitation link or paste its code here.",
                    "سجل الدخول وأكمل التحقق بخطوتين، ثم أعد فتح رابط الدعوة الأصلي أو ألصق رمزه هنا.",
                  )}
                </p>
                <Link
                  className={buttonClass("primary", "lg", "w-full")}
                  href={session ? "/mfa?next=%2Frestricted%2Faccept" : "/login?next=%2Frestricted%2Faccept"}
                >
                  {session ? t("Verify two-factor authentication", "التحقق بخطوتين") : t("Sign in", "تسجيل الدخول")}
                </Link>
              </div>
            )}
          </CardBody>
        </Card>
      </PublicSplit>
    </PublicFrame>
  );
}
