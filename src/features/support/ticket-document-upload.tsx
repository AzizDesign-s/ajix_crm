"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { supportUploadLimit, supportUploadMimes } from "./ticket-document-ingress-model";
export function TicketDocumentUpload({
  organization,
  ticket,
  platform,
  locale,
}: {
  organization: string;
  ticket: string;
  platform: boolean;
  locale: string;
}) {
  const t = (en: string, ar: string) => (locale === "ar" ? ar : en);
  const router = useRouter();
  const [busy, start] = useTransition();
  const [notice, setNotice] = useState("");
  return (
    <form
      className="space-y-2"
      onSubmit={(event) => {
        event.preventDefault();
        const form = event.currentTarget;
        const fields = new FormData(form);
        const file = fields.get("attachment");
        if (!(file instanceof File) || !file.size || file.size > supportUploadLimit) {
          setNotice(t("Select one file up to 3 MB.", "اختر ملفًا واحدًا بحجم لا يتجاوز 3 ميغابايت."));
          return;
        }
        setNotice("");
        start(async () => {
          try {
            const q = new URLSearchParams({
              org: organization,
              ticket,
              mode: platform ? "platform" : "customer",
              visibility: platform ? String(fields.get("visibility")) : "public",
            });
            const response = await fetch("/api/support/documents?" + q.toString(), {
              method: "POST",
              credentials: "same-origin",
              headers: { "Content-Type": file.type, "X-Attachment-Name": encodeURIComponent(file.name) },
              body: file,
            });
            const result = await response.json();
            if (response.ok && result.result === "committed") {
              form.reset();
              setNotice(t("Attachment saved.", "تم حفظ المرفق."));
              router.refresh();
              return;
            }
            if (result.result === "quota")
              setNotice(
                t(
                  "The attachment or workspace storage limit has been reached.",
                  "تم بلوغ حد المرفقات أو سعة تخزين مساحة العمل.",
                ),
              );
            else if (result.result === "busy")
              setNotice(
                t(
                  "Another attachment is processing. Try again later.",
                  "هناك مرفق آخر قيد المعالجة. حاول مجددًا لاحقًا.",
                ),
              );
            else if (result.result === "invalid" || result.result === "too_large")
              setNotice(
                t(
                  "Use a valid PDF, PNG, JPEG or WebP file up to 3 MB.",
                  "استخدم ملف PDF أو PNG أو JPEG أو WebP صالحًا بحجم لا يتجاوز 3 ميغابايت.",
                ),
              );
            else
              setNotice(
                t(
                  "The attachment was not confirmed. Refresh before retrying.",
                  "لم يتم تأكيد المرفق. حدّث الصفحة قبل المحاولة مجددًا.",
                ),
              );
          } catch {
            setNotice(
              t(
                "The attachment was not confirmed. Refresh before retrying.",
                "لم يتم تأكيد المرفق. حدّث الصفحة قبل المحاولة مجددًا.",
              ),
            );
          }
        });
      }}
    >
      <p className="text-xs text-muted">
        {t(
          "PDF, PNG, JPEG or WebP only, up to 3 MB. Do not upload passwords or payment card information.",
          "ملفات PDF أو PNG أو JPEG أو WebP حتى 3 ميغابايت فقط. لا ترفع كلمات مرور أو بيانات بطاقات الدفع.",
        )}
      </p>
      <div className="flex flex-wrap items-end gap-2">
        <label className="space-y-1 text-sm">
          <span>{t("Choose an attachment", "اختر مرفقًا")}</span>
          <Input type="file" name="attachment" accept={supportUploadMimes.join(",")} required disabled={busy} />
        </label>
        {platform ? (
          <label className="space-y-1 text-sm">
            <span>{t("Visibility", "الرؤية")}</span>
            <Select
              name="visibility"
              defaultValue="internal"
              disabled={busy}
              options={[
                { value: "internal", label: t("Internal staff only", "للموظفين فقط") },
                { value: "public", label: t("Visible to this customer", "مرئي لهذا العميل") },
              ]}
            />
          </label>
        ) : null}
        <Button type="submit" size="sm" disabled={busy}>
          {t("Upload attachment", "رفع مرفق")}
        </Button>
      </div>
      <p role="status" className={notice ? "text-sm" : "sr-only"}>
        {notice}
      </p>
    </form>
  );
}
