import { TicketDocumentUpload } from "./ticket-document-upload";
import { Alert } from "@/components/ui/feedback";
import { Badge } from "@/components/ui/badge";
import { integrations } from "@/config/server-env";
import { createClient } from "@/lib/supabase/server";
import { formatNumber } from "@/lib/utils";
import { documentList } from "./ticket-document-model";
import { TicketDocumentDownload } from "./ticket-document-download";
export async function TicketDocumentList({
  organization,
  ticket,
  platform,
  uploadAllowed,
  locale,
}: {
  organization: string;
  ticket: string;
  platform: boolean;
  uploadAllowed: boolean;
  locale: string;
}) {
  const t = (en: string, ar: string) => (locale === "ar" ? ar : en);
  const db = await createClient();
  const result = await db.rpc("read_support_ticket_documents", {
    p_org: organization,
    p_ticket: ticket,
    p_platform: platform,
  });
  if (result.error?.code === "42501") return null;
  const list = documentList.safeParse(result.data);
  const available = !result.error && list.success;
  return (
    <section aria-label={t("Attachments", "المرفقات")} className="space-y-2 border-t border-border pt-3">
      <h3 className="font-semibold">{t("Attachments", "المرفقات")}</h3>
      {available && uploadAllowed && integrations.serviceRole ? (
        <TicketDocumentUpload {...{ organization, ticket, platform, locale }} />
      ) : null}
      {!available ? (
        <Alert>{t("Attachments are currently unavailable.", "المرفقات غير متاحة حاليًا.")}</Alert>
      ) : !list.data.length ? (
        <p className="text-sm text-muted">{t("No attachments on this ticket.", "لا توجد مرفقات لهذه التذكرة.")}</p>
      ) : (
        <>
          {!integrations.serviceRole ? (
            <Alert>{t("Downloads are not configured.", "خدمة التنزيل غير مهيأة.")}</Alert>
          ) : null}
          <ul className="divide-y divide-border">
            {list.data.map((row) => (
              <li key={row.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <div className="min-w-0 text-sm">
                  <bdi className="break-all">{row.file_name}</bdi>
                  <p className="text-muted">
                    {formatNumber(row.size_bytes, locale)} {t("bytes", "بايت")}{" "}
                    {row.visibility === "internal" ? <Badge>{t("Internal", "داخلي")}</Badge> : null}
                  </p>
                </div>
                {integrations.serviceRole ? (
                  <TicketDocumentDownload document={row.id} {...{ organization, ticket, platform, locale }} />
                ) : null}
              </li>
            ))}
          </ul>
          {list.data.length === 30 ? (
            <p className="text-xs text-muted">
              {t("Showing the 30 most recent attachments you can access.", "عرض آخر 30 مرفقًا يمكنك الوصول إليه.")}
            </p>
          ) : null}
        </>
      )}
    </section>
  );
}
