"use client";
import { useLocale, useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/overlay";
export function WorkspaceEmployeeDirectoryExport() {
  const locale = useLocale(),
    t = useTranslations("workspaceEmployeeDirectoryExport"),
    c = useTranslations("common");
  const [open, setOpen] = useState(false),
    [error, setError] = useState(false),
    [pending, transition] = useTransition();
  async function download() {
    setError(false);
    try {
      const response = await fetch("/api/team/export", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ confirmed: true, locale: locale === "ar" ? "ar" : "en" }),
        cache: "no-store",
      });
      if (!response.ok || !response.headers.get("content-type")?.startsWith("text/csv")) {
        setError(true);
        return;
      }
      const url = URL.createObjectURL(await response.blob()),
        link = document.createElement("a");
      link.href = url;
      link.download = "employees-authorized.csv";
      document.body.append(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 30000);
      setOpen(false);
    } catch {
      setError(true);
    }
  }
  return (
    <Modal
      size="sm"
      title={t("title")}
      description={t("description")}
      open={open}
      onOpenChange={(value) => {
        if (!pending) {
          setError(false);
          setOpen(value);
        }
      }}
      trigger={
        <Button variant="outline" size="sm">
          <Download aria-hidden />
          {t("title")}
        </Button>
      }
      footer={
        <>
          <Button variant="outline" onClick={() => setOpen(false)} disabled={pending}>
            {c("cancel")}
          </Button>
          <Button onClick={() => transition(download)} loading={pending}>
            {t("confirm")}
          </Button>
        </>
      }
    >
      {error ? (
        <p role="alert" className="text-sm text-danger">
          {t("error")}
        </p>
      ) : null}
    </Modal>
  );
}
