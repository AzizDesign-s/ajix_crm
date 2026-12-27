"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { updateRestrictedTask } from "./actions";
export function TaskControls({
  org,
  task,
  status,
  locale,
}: {
  org: string;
  task: string;
  status: "open" | "in_progress";
  locale: string;
}) {
  const [pending, start] = useTransition(),
    [message, notice] = useState("");
  const router = useRouter();
  const t = (en: string, ar: string) => (locale === "ar" ? ar : en);
  function update(next: "in_progress" | "completed") {
    start(async () => {
      try {
        const result = await updateRestrictedTask({ org, task, expected: status, status: next });
        notice(
          result === "updated"
            ? t("Task updated.", "تم تحديث المهمة.")
            : result === "conflict"
              ? t("The task changed. Refresh to review.", "تغيرت المهمة. حدّث الصفحة للمراجعة.")
              : t("Task update unavailable.", "تحديث المهمة غير متاح."),
        );
        if (result !== "unavailable") router.refresh();
      } catch {
        notice(t("Task update unavailable.", "تحديث المهمة غير متاح."));
      }
    });
  }
  return (
    <div className="flex flex-wrap gap-2">
      {status === "open" ? (
        <Button type="button" size="sm" variant="outline" disabled={pending} onClick={() => update("in_progress")}>
          {t("Start task", "ابدأ المهمة")}
        </Button>
      ) : null}
      <Button type="button" size="sm" disabled={pending} onClick={() => update("completed")}>
        {t("Mark complete", "تحديد كمكتملة")}
      </Button>
      <p role="status" className="w-full text-sm text-muted">
        {message}
      </p>
    </div>
  );
}
