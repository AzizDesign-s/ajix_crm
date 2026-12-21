"use client";

import { useLocale } from "next-intl";
import { useEffect, useState } from "react";
import type { PlatformStatus as Status } from "@/features/platform/platform-status-model";
import { Link } from "@/i18n/navigation";
import styles from "./dashboard-shell.module.css";

const en = {
  checking: "Checking",
  operational: "Operational",
  issues: "Issues detected",
  no_activity: "No activity yet",
  worker_unverified: "Worker not verified",
  unknown: "Status unavailable",
  details: "Based on recorded maintenance runs, jobs, and webhooks. Open System Health for details.",
};

const ar: typeof en = {
  checking: "جارٍ التحقق",
  operational: "يعمل بشكل طبيعي",
  issues: "رُصدت مشكلات",
  no_activity: "لا يوجد نشاط بعد",
  worker_unverified: "لم يُتحقق من عامل الصيانة",
  unknown: "الحالة غير متاحة",
  details: "استنادًا إلى عمليات الصيانة والمهام وطلبات الويب المسجّلة. افتح حالة النظام للتفاصيل.",
};

export function PlatformStatus() {
  const locale = useLocale();
  const copy = locale === "ar" ? ar : en;
  const [status, setStatus] = useState<Status | "checking">("checking");

  useEffect(() => {
    let active = true;
    let request: AbortController | undefined;
    const refresh = async () => {
      if (request || document.visibilityState !== "visible") return;
      const controller = new AbortController();
      request = controller;
      const timer = window.setTimeout(() => controller.abort(), 7000);
      try {
        const response = await fetch("/api/admin/platform-status", { cache: "no-store", signal: controller.signal });
        const result: { status?: unknown } = response.ok ? await response.json() : {};
        if (active) {
          const value = result.status;
          setStatus(
            value === "operational" || value === "issues" || value === "no_activity" || value === "worker_unverified"
              ? value
              : "unknown",
          );
        }
      } catch {
        if (active) setStatus("unknown");
      } finally {
        window.clearTimeout(timer);
        request = undefined;
      }
    };

    void refresh();
    const interval = window.setInterval(refresh, 60_000);
    document.addEventListener("visibilitychange", refresh);
    window.addEventListener("online", refresh);
    const offline = () => {
      request?.abort();
      setStatus("unknown");
    };
    window.addEventListener("offline", offline);
    return () => {
      active = false;
      request?.abort();
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", refresh);
      window.removeEventListener("online", refresh);
      window.removeEventListener("offline", offline);
    };
  }, []);

  return (
    <Link
      href="/admin/integrations?tab=health"
      className={styles.statusBadge}
      data-status={status}
      aria-label={copy[status] + ". " + copy.details}
      title={copy[status] + ". " + copy.details}
    >
      <span className={styles.statusDot} aria-hidden="true" />
      <span className={styles.statusLabel} aria-live="polite">
        {copy[status]}
      </span>
    </Link>
  );
}
