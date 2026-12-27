"use client";
import { useState, useSyncExternalStore, useTransition } from "react";
import { Button, buttonClass } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Link } from "@/i18n/navigation";
import { acceptRestrictedLink } from "./link-accept-action";

const token = /^rl_[0-9a-f]{64}$/;
function subscribe(fn: () => void) {
  window.addEventListener("hashchange", fn);
  return () => window.removeEventListener("hashchange", fn);
}
function read() {
  return window.location.hash.slice(1);
}
function serverRead() {
  return "";
}
export function RestrictedLinkAcceptForm({ locale }: { locale: string }) {
  const t = (en: string, ar: string) => (locale === "ar" ? ar : en);
  const fragment = useSyncExternalStore(subscribe, read, serverRead);
  const [edited, setEdited] = useState<string | null>(null);
  const [status, setStatus] = useState<Awaited<ReturnType<typeof acceptRestrictedLink>> | null>(null);
  const [pending, start] = useTransition();
  const value = edited ?? (token.test(fragment) ? fragment : "");
  const code = value.trim().split("#").at(-1) ?? "";
  const reserve = t(
    "This link cannot currently be accepted. Ask the workspace administrator to review the invitation.",
    "لا يمكن قبول هذا الرابط حاليا. اطلب من مسؤول مساحة العمل مراجعة الدعوة.",
  );
  const notice =
    status === "accepted"
      ? t("Invitation accepted.", "تم قبول الدعوة.")
      : status === "mfa_required"
        ? t("Complete two-factor verification and reopen the invitation.", "أكمل التحقق بخطوتين ثم افتح الدعوة مجددا.")
        : status === "conflict"
          ? t(
              "The invitation changed or was being updated. Check the link and try again.",
              "تغيرت الدعوة أو كانت قيد التحديث. تحقق من الرابط وحاول مجددا.",
            )
          : status
            ? reserve
            : null;
  return status === "accepted" ? (
    <div className="space-y-4">
      <p role="status">{notice}</p>
      <Link className={buttonClass()} href="/restricted">
        {t("Open restricted workspace", "فتح مساحة العمل المقيدة")}
      </Link>
    </div>
  ) : (
    <form
      className="grid gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        if (!token.test(code) || pending) return;
        start(async () => {
          try {
            const result = await acceptRestrictedLink(code);
            setStatus(result);
            if (result === "accepted") {
              setEdited("");
              window.history.replaceState(window.history.state, "", window.location.pathname + window.location.search);
            }
          } catch {
            setStatus("unavailable");
          }
        });
      }}
    >
      <label className="space-y-1 text-sm">
        <span>{t("Invitation link or code", "رابط الدعوة أو رمزها")}</span>
        <Input
          dir="ltr"
          type="password"
          autoComplete="off"
          value={value}
          maxLength={400}
          onChange={(event) => {
            setEdited(event.target.value);
            setStatus(null);
          }}
          required
          disabled={pending}
        />
      </label>
      <Button type="submit" disabled={!token.test(code) || pending}>
        {t("Accept invitation", "قبول الدعوة")}
      </Button>
      <div role="status" aria-live="polite" className="text-sm">
        {notice}
      </div>
    </form>
  );
}
