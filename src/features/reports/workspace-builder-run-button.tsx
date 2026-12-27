"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { recordBuilderRun } from "./workspace-builder-runs-action";
export function BuilderRunButton({ definition, locale }: { definition: string; locale: string }) {
  const [busy, start] = useTransition();
  const [notice, setNotice] = useState("");
  const [request, setRequest] = useState<string>();
  const router = useRouter();
  const t = (en: string, ar: string) => (locale === "ar" ? ar : en);
  return (
    <div className="space-y-2">
      <Button
        type="button"
        size="sm"
        disabled={busy}
        onClick={() => {
          const id = request ?? crypto.randomUUID();
          setRequest(id);
          setNotice("");
          start(async () => {
            const ok = await recordBuilderRun({ definition, request: id }).catch(() => false);
            if (ok) {
              setRequest(undefined);
              router.refresh();
            }
            setNotice(
              ok
                ? t("Run completed and recorded.", "اكتمل التشغيل وتم تسجيله.")
                : t(
                    "The run could not be confirmed. Refresh or retry.",
                    "تعذر تأكيد التشغيل. حدّث الصفحة أو حاول مرة أخرى.",
                  ),
            );
          });
        }}
      >
        {t("Run now and record", "تشغيل الآن وتسجيله")}
      </Button>
      <p role="status" className={notice ? "text-sm" : "sr-only"}>
        {notice}
      </p>
    </div>
  );
}
