"use client";

import { Eye } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/overlay";
import { replaceTemplateTokens } from "@/lib/email/template-tokens";

const samples = {
  en: {
    first_name: "Noor",
    last_name: "Example",
    full_name: "Noor Example",
    company: "Example Studio",
    sender_name: "Morgan Example",
    organization: "Example Workspace",
  },
  ar: {
    first_name: "نور",
    last_name: "مثال",
    full_name: "نور مثال",
    company: "استوديو مثال",
    sender_name: "مروان مثال",
    organization: "مساحة عمل تجريبية",
  },
};

export function ComposeEmailPreview({ to, subject, body }: { to: string; subject: string; body: string }) {
  const t = useTranslations("communication");
  const locale = useLocale() === "ar" ? "ar" : "en";
  const vars = samples[locale];
  const previewSubject = replaceTemplateTokens(subject, vars);
  const previewBody = replaceTemplateTokens(body, vars);
  return (
    <Modal
      size="lg"
      title={t("draftPreview")}
      description={t("draftPreviewNote")}
      trigger={
        <Button type="button" variant="outline" disabled={!subject.trim() && !body.trim()}>
          <Eye aria-hidden />
          {t("draftPreview")}
        </Button>
      }
    >
      <dl className="space-y-4">
        <div>
          <dt className="text-xs font-semibold text-muted">{t("to")}</dt>
          <dd className="break-all">
            <bdi>{to.trim() || "recipient@example.test"}</bdi>
          </dd>
        </div>
        <div>
          <dt className="text-xs font-semibold text-muted">{t("subject")}</dt>
          <dd dir="auto" className="break-words">
            {previewSubject || "—"}
          </dd>
        </div>
        <div>
          <dt className="text-xs font-semibold text-muted">{t("body")}</dt>
          <dd
            dir="auto"
            className="rounded-lg border border-border bg-surface-muted p-3 text-sm break-words whitespace-pre-wrap"
          >
            {previewBody || "—"}
          </dd>
        </div>
      </dl>
    </Modal>
  );
}
