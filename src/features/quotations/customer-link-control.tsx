"use client";
import { useLocale, useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Modal } from "@/components/ui/overlay";
import { changeQuotationCustomerLink } from "./customer-link-action";
export function QuotationCustomerLinkControl({
  quote,
  version,
  canIssue,
}: {
  quote: string;
  version: string;
  canIssue: boolean;
}) {
  const t = useTranslations("quotationCustomerLink");
  const locale = useLocale();
  const [open, setOpen] = useState(false);
  const [link, setLink] = useState("");
  const [status, setStatus] = useState<"failed" | "revoked" | "copied" | null>(null);
  const [pending, start] = useTransition();
  function act(intent: "issue" | "revoke") {
    setStatus(null);
    setLink("");
    start(async () => {
      const result = await changeQuotationCustomerLink({ quote, version, intent }).catch(() => null);
      if (!result) {
        setStatus("failed");
        return;
      }
      if ("token" in result) setLink(window.location.origin + "/" + locale + "/quotation-response#" + result.token);
      else setStatus("revoked");
    });
  }
  return (
    <>
      <Button variant="outline" onClick={() => setOpen(true)}>
        {t("manage")}
      </Button>
      <Modal
        title={t("manage")}
        open={open}
        onOpenChange={(value) => {
          setOpen(value);
          if (!value) {
            setLink("");
            setStatus(null);
          }
        }}
        footer={
          <>
            <Button variant="outline" disabled={pending} onClick={() => act("revoke")}>
              {t("revoke")}
            </Button>
            {canIssue ? (
              <Button disabled={pending} onClick={() => act("issue")}>
                {t("issue")}
              </Button>
            ) : null}
            <Button
              variant="ghost"
              onClick={() => {
                setOpen(false);
                setLink("");
                setStatus(null);
              }}
            >
              {t("close")}
            </Button>
          </>
        }
      >
        <p className="text-sm text-muted">{t("manageHelp")}</p>
        {link ? (
          <div className="mt-3 flex flex-wrap gap-2">
            <Input readOnly dir="ltr" value={link} aria-label={t("manage")} />
            <Button
              variant="outline"
              onClick={() =>
                void navigator.clipboard.writeText(link).then(
                  () => setStatus("copied"),
                  () => setStatus("failed"),
                )
              }
            >
              {t("copy")}
            </Button>
          </div>
        ) : null}
        {status ? (
          <p className="mt-2 text-sm" role="status">
            {t(status)}
          </p>
        ) : null}
      </Modal>
    </>
  );
}
