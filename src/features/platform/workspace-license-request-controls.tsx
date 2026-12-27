"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { FullSeatImpactDetails, PendingFullSeatImpact } from "./full-seat-impact-details";
import { previewFullSeatImpact } from "./full-seat-impact-actions";
import type { FullSeatImpact } from "./full-seat-impact-model";
import { changeLicenseRequest } from "./workspace-license-request-actions";
import type { Requests } from "./workspace-license-request-model";
type Outcome = "cancel" | "reviewed" | "declined";
export function LicenseRequestControls({
  scope,
  target,
  locale,
  canManage,
  rows,
}: {
  scope: "workspace" | "platform";
  target: string;
  locale: string;
  canManage: boolean;
  rows: Requests;
}) {
  const router = useRouter(),
    [pending, start] = useTransition(),
    [notice, setNotice] = useState(""),
    [confirm, setConfirm] = useState<{ id: string; intent: Outcome } | null>(null);
  const [previewing, startPreview] = useTransition();
  const [preview, setPreview] = useState<FullSeatImpact | null | undefined>(undefined);
  const t = (en: string, ar: string) => (locale === "ar" ? ar : en);
  const date = new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeZone: "UTC" });
  const number = new Intl.NumberFormat(locale);
  const statuses = {
    pending: t("Pending review", "قيد المراجعة"),
    cancelled: t("Cancelled", "ملغى"),
    reviewed: t("Reviewed • no changes applied", "تمت المراجعة دون تطبيق تغييرات"),
    declined: t("Declined", "مرفوض"),
  };
  const kinds = {
    increase: t("Increase Full seats", "زيادة مقاعد الترخيص الكامل"),
    reduce_at_renewal: t("Reduce Full seats at renewal", "خفض مقاعد الترخيص الكامل عند التجديد"),
  };
  const buttons = {
    cancel: t("Cancel request", "إلغاء الطلب"),
    reviewed: t("Mark reviewed", "تحديد كمراجَع"),
    declined: t("Decline", "رفض"),
  };
  const messages = {
    requested: t("Request saved for review.", "حُفظ الطلب للمراجعة."),
    duplicate: t("A pending request already exists.", "يوجد طلب معلّق بالفعل."),
    cancelled: statuses.cancelled,
    reviewed: statuses.reviewed,
    declined: statuses.declined,
    not_pending: t("This request is no longer pending.", "لم يعد الطلب معلقاً."),
    unavailable: t(
      "Could not complete this action. Reductions require an upcoming renewal date.",
      "تعذر إكمال الإجراء. يتطلب الخفض تاريخ تجديد قادماً.",
    ),
    invalid: t("Enter a valid Full seat change.", "أدخل تغييراً صالحاً لمقاعد الترخيص الكامل."),
  };
  const run = (data: object) => {
    setNotice("");
    start(async () => {
      try {
        const result = await changeLicenseRequest({ scope, target, ...data });
        setNotice(messages[result]);
        setConfirm(null);
        router.refresh();
      } catch {
        setNotice(messages.unavailable);
      }
    });
  };
  const actions: Outcome[] = scope === "workspace" ? ["cancel"] : ["reviewed", "declined"];
  return (
    <div className="space-y-4 p-4 sm:p-5">
      {scope === "workspace" && canManage && !rows.some((row) => row.status === "pending") ? (
        <form
          className="flex flex-wrap items-end gap-3"
          onChange={() => setPreview(undefined)}
          onSubmit={(event) => {
            event.preventDefault();
            const form = new FormData(event.currentTarget);
            setPreview(undefined);
            run({ intent: "submit", kind: form.get("kind"), quantity: Number(form.get("quantity")) });
          }}
        >
          <label className="min-w-32 flex-1 space-y-1 text-sm">
            <span>{t("Change", "التغيير")}</span>
            <Select
              name="kind"
              disabled={previewing || pending}
              options={[
                { value: "increase", label: kinds.increase },
                { value: "reduce_at_renewal", label: kinds.reduce_at_renewal },
              ]}
            />
          </label>
          <label className="min-w-32 flex-1 space-y-1 text-sm">
            <span>{t("Seats to add or remove", "المقاعد المراد إضافتها أو إزالتها")}</span>
            <Input
              disabled={previewing || pending}
              type="number"
              name="quantity"
              min={1}
              max={100000}
              step={1}
              required
              dir="ltr"
            />
          </label>
          <Button
            type="button"
            variant="outline"
            disabled={previewing || pending}
            onClick={(event) => {
              const form = event.currentTarget.form;
              if (!form?.reportValidity()) return;
              const query = new FormData(form);
              startPreview(async () => {
                try {
                  setPreview(
                    await previewFullSeatImpact({
                      scope,
                      target,
                      kind: query.get("kind"),
                      quantity: Number(query.get("quantity")),
                    }),
                  );
                } catch {
                  setPreview(null);
                }
              });
            }}
          >
            {t("Preview seat impact", "معاينة أثر تغيير المقاعد")}
          </Button>
          <Button type="submit" disabled={pending || previewing}>
            {t("Request review", "طلب المراجعة")}
          </Button>
          {preview === null ? (
            <p role="status" className="w-full text-sm text-muted">
              {t("Seat impact is unavailable.", "تعذر تحميل معاينة الأثر.")}
            </p>
          ) : preview ? (
            <div className="w-full">
              <FullSeatImpactDetails impact={preview} locale={locale} />
            </div>
          ) : null}
        </form>
      ) : null}
      {rows.length ? (
        <ul className="divide-y divide-border rounded-lg border border-border">
          {rows.map((row) => (
            <li className="space-y-2 p-3" key={row.id}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-medium">
                  {kinds[row.request_kind]} · {number.format(row.quantity)}
                </span>
                <Badge>{statuses[row.status]}</Badge>
              </div>
              <p className="text-sm text-muted">
                {t("Requested", "تاريخ الطلب")}{" "}
                <time dateTime={row.requested_at}>{date.format(new Date(row.requested_at))}</time>
                {row.renewal_at ? (
                  <>
                    {" "}
                    · {t("Renewal at time of request", "التجديد وقت الطلب")}{" "}
                    <time dateTime={row.renewal_at}>{date.format(new Date(row.renewal_at))}</time>
                  </>
                ) : null}
              </p>
              {row.status === "pending" && scope === "platform" ? (
                <PendingFullSeatImpact
                  scope={scope}
                  target={target}
                  kind={row.request_kind}
                  quantity={row.quantity}
                  locale={locale}
                />
              ) : null}
              {row.status === "pending" && canManage ? (
                <div className="flex flex-wrap gap-2">
                  {confirm?.id === row.id ? (
                    <>
                      <Button variant="outline" size="sm" disabled={pending} onClick={() => setConfirm(null)}>
                        {t("Back", "رجوع")}
                      </Button>
                      <Button size="sm" disabled={pending} onClick={() => run(confirm)}>
                        {t("Confirm", "تأكيد")}: {buttons[confirm.intent]}
                      </Button>
                    </>
                  ) : (
                    actions.map((intent) => (
                      <Button
                        key={intent}
                        size="sm"
                        variant="outline"
                        disabled={pending}
                        onClick={() => setConfirm({ id: row.id, intent })}
                      >
                        {buttons[intent]}
                      </Button>
                    ))
                  )}
                </div>
              ) : null}
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted">{t("No license requests recorded.", "لا توجد طلبات ترخيص مسجلة.")}</p>
      )}
      <p role="status" className="text-sm">
        {pending ? t("Saving…", "جارٍ الحفظ…") : notice}
      </p>
    </div>
  );
}
