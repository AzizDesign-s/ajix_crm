"use client";
import { Download } from "lucide-react";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { downloadTicketDocument } from "./ticket-document-action";
export function TicketDocumentDownload({
  organization,
  ticket,
  document,
  platform,
  locale,
}: {
  organization: string;
  ticket: string;
  document: string;
  platform: boolean;
  locale: string;
}) {
  const [failed, setFailed] = useState(false);
  const [busy, start] = useTransition();
  const ar = locale === "ar";
  return (
    <div className="text-sm">
      <Button
        variant="outline"
        size="sm"
        disabled={busy}
        onClick={() => {
          setFailed(false);
          start(async () => {
            const href = await downloadTicketDocument({ organization, ticket, document, platform }).catch(() => null);
            if (!href) {
              setFailed(true);
              return;
            }
            window.location.assign(href);
          });
        }}
      >
        <Download aria-hidden className="size-4" />
        {ar ? "تنزيل" : "Download"}
      </Button>
      <p role="status" className={failed ? "mt-1 text-muted" : "sr-only"}>
        {failed ? (ar ? "تعذر تنزيل المرفق." : "The attachment could not be downloaded.") : ""}
      </p>
    </div>
  );
}
