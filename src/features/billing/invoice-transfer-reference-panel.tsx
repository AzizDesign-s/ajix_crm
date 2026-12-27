import { TwoFactorLink } from "@/components/shared/two-factor-link";
import { Card, CardHeader } from "@/components/ui/card";
import { ErrorState } from "@/components/ui/feedback";
import { getAccessSummary } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { transferReferenceSchema } from "./invoice-transfer-reference-view";
import { InvoiceTransferReferenceControls } from "./invoice-transfer-reference-controls";
export async function InvoiceTransferReferencePanel({
  organization,
  invoice,
  locale,
  platform = false,
  canManage,
}: {
  organization: string;
  invoice: string;
  locale: string;
  platform?: boolean;
  canManage: boolean;
}) {
  const t = (en: string, ar: string) => (locale === "ar" ? ar : en);
  const title = t("Manual transfer references", "مراجع التحويل اليدوي");
  if ((await getAccessSummary())?.aal !== "aal2")
    return (
      <Card>
        <CardHeader
          title={title}
          description={t(
            "Complete two-factor verification to access references.",
            "أكمل التحقق الثنائي للوصول إلى المراجع.",
          )}
          actions={<TwoFactorLink next={(platform ? "/admin/billing/" : "/app/billing?invoice=") + invoice} />}
        />
      </Card>
    );
  const db = await createClient();
  const result = await db.rpc("read_invoice_transfer_references", {
    p_org: organization,
    p_invoice: invoice,
    p_platform: platform,
  });
  if (result.error?.code === "42501") return null;
  const view = transferReferenceSchema.safeParse(result.data);
  return (
    <Card>
      <CardHeader
        title={title}
        description={t(
          "A reference is for manual review only. It is not proof of bank settlement and does not update the invoice balance.",
          "المرجع للمراجعة اليدوية فقط. لا يثبت التسوية البنكية ولا يغيّر رصيد الفاتورة.",
        )}
      />
      {result.error || !view.success ? (
        <ErrorState title={t("Transfer references are unavailable.", "مراجع التحويل غير متاحة.")} />
      ) : (
        <InvoiceTransferReferenceControls
          {...{ organization, invoice, locale, platform, canManage }}
          data={view.data}
        />
      )}
    </Card>
  );
}
