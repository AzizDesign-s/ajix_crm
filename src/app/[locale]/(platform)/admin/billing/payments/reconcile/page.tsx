import { PageHeader } from "@/components/ui/page-header";
import { canPlatform } from "@/lib/permissions";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { requirePlatform } from "@/lib/auth/platform";
import { ReconcileForm } from "./form";
export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  return { title: (await params).locale === "ar" ? "مقارنة المدفوعات" : "Payment comparison" };
}

export default async function ReconciliationPage({ params }: { params: Promise<{ locale: string }> }) {
  const access = await requirePlatform("billing.read");
  const ar = (await params).locale === "ar";
  const title = ar ? "معاينة مطابقة المدفوعات" : "Payment reconciliation preview";
  return (
    <div className="space-y-6">
      <PageHeader
        title={title}
        description={
          ar
            ? "قارن قيداً واحداً من كشف الحساب بسجل المدفوعات. المعاينة لا تحفظ القيد ولا تتحقق من التسوية المصرفية."
            : "Compare one statement entry with the recorded payments register. The preview does not save an entry or verify settlement."
        }
        breadcrumbs={[
          { label: ar ? "سجل المدفوعات" : "Payment register", href: "/admin/billing/payments" },
          { label: title },
        ]}
      />
      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <Card>
          <ReconcileForm ar={ar} canConfirm={canPlatform(access, "billing.manage")} />
        </Card>
        <Card>
          <CardHeader title={ar ? "كيف تعمل المقارنة" : "How the comparison works"} />
          <CardBody>
            <ol className="space-y-4 text-sm">
              {(ar
                ? [
                    ["انقل قيداً واحداً", "أدخل رقم الفاتورة والعملة والمبلغ والتاريخ كما تظهر في كشف الحساب."],
                    ["اقرأ النتيجة", "تظهر المطابقة فقط إذا تطابقت الحقول الأربعة مع دفعة مسجلة."],
                    ["راجع ثم أكّد", "التأكيد يحفظ مؤشراً داخلياً. لا تتغير الأرصدة ولا تُثبت التسوية المصرفية."],
                  ]
                : [
                    [
                      "Copy one entry",
                      "Enter the invoice number, currency, amount and date as they appear on the statement.",
                    ],
                    ["Read the result", "It matches only when all four fields agree with a recorded payment."],
                    [
                      "Check, then confirm",
                      "Confirming saves an internal marker. Balances do not change and settlement is not proven.",
                    ],
                  ]
              ).map(([name, body], index) => (
                <li key={name} className="flex gap-3">
                  <span
                    aria-hidden
                    className="grid size-7 shrink-0 place-items-center rounded-full bg-primary-soft text-xs font-semibold text-primary-soft-foreground"
                  >
                    {index + 1}
                  </span>
                  <span>
                    <span className="block font-medium">{name}</span>
                    <span className="block text-muted">{body}</span>
                  </span>
                </li>
              ))}
            </ol>
          </CardBody>
        </Card>
      </div>
    </div>
  );
}
