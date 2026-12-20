"use client";
import { useId, useRef, useState, useSyncExternalStore } from "react";
import { Copy } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  absoluteAnalyticsShareLink,
  analyticsSharePath,
  type AnalyticsShareConfiguration,
} from "./analytics-share-link-model";

const subscribe = () => () => {};
const getOrigin = () => window.location.origin;
const getServerOrigin = () => "";

export function AnalyticsShareLink({
  locale,
  configuration,
}: {
  locale: string;
  configuration: AnalyticsShareConfiguration;
}) {
  const origin = useSyncExternalStore(subscribe, getOrigin, getServerOrigin);
  const id = useId();
  const ref = useRef<HTMLInputElement>(null);
  const [notice, setNotice] = useState<{ value: string; copied: boolean }>();
  const path = analyticsSharePath(locale, configuration);
  if (!path) return null;
  const value = (origin && absoluteAnalyticsShareLink(origin, path)) || path;
  const tr = (en: string, ar: string) => (locale === "ar" ? ar : en);
  async function copy() {
    try {
      if (!absoluteAnalyticsShareLink(origin, path!)) throw Error("Link not ready");
      await navigator.clipboard.writeText(value);
      setNotice({ value, copied: true });
    } catch {
      ref.current?.focus();
      ref.current?.select();
      setNotice({ value, copied: false });
    }
  }
  return (
    <section aria-labelledby={id} className="space-y-2 rounded-xl border border-border p-4 text-sm">
      <label htmlFor={id + "-url"} id={id} className="font-semibold">
        {tr("Share report configuration", "مشاركة إعدادات التقرير")}
      </label>
      <p id={id + "-help"} className="text-muted">
        {tr(
          "This link contains dates, currency and metrics only. It includes no results and still requires Analytics access.",
          "يتضمن الرابط التواريخ والعملة والمقاييس فقط. لا يتضمن النتائج ويظل الوصول إلى التحليلات مطلوباً.",
        )}
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <Input
          ref={ref}
          id={id + "-url"}
          aria-describedby={id + "-help"}
          className="min-w-0 flex-1"
          dir="ltr"
          value={value}
          readOnly
          onFocus={(event) => event.currentTarget.select()}
        />
        <Button type="button" variant="outline" onClick={() => void copy()}>
          <Copy aria-hidden="true" className="size-4" />
          {tr("Copy link", "نسخ الرابط")}
        </Button>
      </div>
      <p role="status" className="text-muted">
        {notice?.value === value
          ? notice.copied
            ? tr("Link copied.", "تم نسخ الرابط.")
            : tr("Link selected. Use your device’s copy command.", "تم تحديد الرابط. استخدم أمر النسخ في جهازك.")
          : ""}
      </p>
    </section>
  );
}
