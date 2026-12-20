import { PageHeader } from "@/components/ui/page-header";
import { canPlatform } from "@/lib/permissions";
import { Card } from "@/components/ui/card";
import { requirePlatform } from "@/lib/auth/platform";
import { ReconcileForm } from "./form";
export default async function ReconciliationPage({ params }: { params: Promise<{ locale: string }> }) {
  const access = await requirePlatform("billing.read");
  const ar = (await params).locale === "ar";
  const title = ar ? "معاينة مطابقة المدفوعات" : "Payment reconciliation preview";
  return (
    <div className="space-y-4">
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
      <Card>
        <ReconcileForm ar={ar} canConfirm={canPlatform(access, "billing.manage")} />
      </Card>
    </div>
  );
}
