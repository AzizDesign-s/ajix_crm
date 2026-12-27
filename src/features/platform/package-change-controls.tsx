"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Select } from "@/components/ui/select";
import { CardBody } from "@/components/ui/card";
import { formatDate } from "@/lib/utils";
import type { PackageChangeView } from "./package-change-model";
import { WorkspacePackageOfferComparison } from "./workspace-package-offer-comparison";
import type { WorkspaceOfferComparison } from "./workspace-package-offer-model";
import { changePackageInquiry } from "./package-change-action";

type Action = "cancelled" | "reviewed" | "declined";
export function PackageChangeControls({
  organization,
  locale,
  platform,
  canManage,
  data,
  comparison,
}: {
  organization: string;
  locale: string;
  platform: boolean;
  canManage: boolean;
  data: PackageChangeView;
  comparison?: WorkspaceOfferComparison | null;
}) {
  const t = (e: string, a: string) => (locale === "ar" ? a : e);
  const router = useRouter();
  const [busy, start] = useTransition();
  const [notice, setNotice] = useState("");
  const [confirm, setConfirm] = useState<{ id: string; intent: Action } | null>(null);
  const labels = {
    pending: t("Pending review", "بانتظار المراجعة"),
    reviewed: t("Reviewed, not approved", "تمت المراجعة دون اعتماد"),
    cancelled: t("Cancelled", "ملغى"),
    declined: t("Declined", "مرفوض"),
  };
  const directions = { upgrade: t("Upgrade", "ترقية"), downgrade: t("Downgrade", "خفض الباقة") };
  const actions = {
    cancelled: t("Cancel inquiry", "إلغاء الاستفسار"),
    reviewed: t("Mark reviewed", "تسجيل المراجعة"),
    declined: t("Decline", "رفض"),
  };
  const run = (input: object) => {
    setNotice("");
    start(async () => {
      const result = await changePackageInquiry({ organization, subscription: data.subscription, ...input }).catch(
        () => "unavailable" as const,
      );
      const messages = {
        requested: t("Inquiry submitted. Your agreement is unchanged.", "تم إرسال الاستفسار. الاتفاق الحالي لم يتغير."),
        duplicate: t("A package inquiry is already pending.", "هناك استفسار باقة قيد المراجعة."),
        not_pending: t("This inquiry is no longer pending.", "لم يعد هذا الاستفسار قيد المراجعة."),
        conflict: t(
          "The agreement or offer changed. Refresh and check it again.",
          "تغير الاتفاق أو العرض. حدّث الصفحة وتحقق مرة أخرى.",
        ),
        invalid: t("Choose a published offer and a change type.", "اختر عرضًا منشورًا ونوع التغيير."),
        forbidden: t("You are not authorized to do that.", "ليس لديك إذن لتنفيذ هذا الإجراء."),
        unavailable: t("The inquiry could not be updated.", "تعذر تحديث الاستفسار."),
        ...labels,
      };
      setNotice(messages[result]);
      setConfirm(null);
      router.refresh();
    });
  };
  const pending = data.rows.some((r) => r.status === "pending");
  return (
    <CardBody className="space-y-4">
      {!platform ? (
        comparison ? (
          <WorkspacePackageOfferComparison data={comparison} locale={locale} />
        ) : (
          <p role="status" className="text-sm text-muted">
            {t("Package comparison could not load.", "تعذر تحميل مقارنة الباقات.")}
          </p>
        )
      ) : null}
      {!platform &&
        canManage &&
        !pending &&
        (data.can_request && data.source && data.offers.length > 0 ? (
          <form
            className="flex flex-wrap items-end gap-3"
            onSubmit={(event) => {
              event.preventDefault();
              const f = new FormData(event.currentTarget);
              run({ intent: "request", source: data.source, target: f.get("offer"), direction: f.get("direction") });
            }}
          >
            <label className="min-w-40 flex-1 space-y-1 text-sm">
              <span>{t("Target offer", "العرض المطلوب")}</span>
              <Select
                required
                name="offer"
                disabled={busy}
                defaultValue=""
                options={[
                  { value: "", label: t("Select a published offer", "اختر عرضًا منشورًا") },
                  ...data.offers.map((o) => ({
                    value: o.id,
                    label: o.name + " · " + t("Version", "الإصدار") + " " + o.version,
                  })),
                ]}
              />
            </label>
            <label className="min-w-32 flex-1 space-y-1 text-sm">
              <span>{t("Change type", "نوع التغيير")}</span>
              <Select
                required
                name="direction"
                disabled={busy}
                defaultValue=""
                options={[
                  { value: "", label: t("Select type", "اختر النوع") },
                  { value: "upgrade", label: directions.upgrade },
                  { value: "downgrade", label: directions.downgrade },
                ]}
              />
            </label>
            <Button disabled={busy} type="submit">
              {t("Request a quote review", "طلب مراجعة عرض السعر")}
            </Button>
          </form>
        ) : (
          <p className="text-sm text-muted">
            {t(
              "No alternative published offers are available for this agreement.",
              "لا توجد عروض بديلة منشورة لهذا الاتفاق.",
            )}
          </p>
        ))}
      <p role="status" className={notice ? "text-sm" : "sr-only"}>
        {notice}
      </p>
      {data.rows.length === 0 ? (
        <p className="text-sm text-muted">{t("No package inquiries yet.", "لا توجد استفسارات بعد.")}</p>
      ) : (
        <ul className="divide-y divide-border">
          {data.rows.map((r) => (
            <li key={r.id} className="space-y-2 py-3">
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <strong>
                  {r.offer_name} · {t("Version", "الإصدار")} {r.offer_version}
                </strong>
                <Badge>{directions[r.direction]}</Badge>
                <Badge>{labels[r.status]}</Badge>
                <span className="text-muted">{formatDate(r.created_at, locale)}</span>
              </div>
              {r.status === "pending" && !r.current_offer ? (
                <p className="text-sm text-muted">
                  {t("The original agreement or offer is no longer current.", "لم يعد الاتفاق أو العرض الأصلي ساريًا.")}
                </p>
              ) : null}
              {canManage && r.status === "pending" && (
                <div className="flex flex-wrap gap-2">
                  {confirm?.id === r.id ? (
                    <>
                      <span className="self-center text-sm">{actions[confirm.intent]}?</span>
                      <Button size="sm" disabled={busy} onClick={() => run({ intent: confirm.intent, request: r.id })}>
                        {t("Confirm", "تأكيد")}
                      </Button>
                      <Button size="sm" variant="outline" disabled={busy} onClick={() => setConfirm(null)}>
                        {t("Go back", "رجوع")}
                      </Button>
                    </>
                  ) : (
                    (platform
                      ? r.current_offer
                        ? ["reviewed", "declined"]
                        : ["declined"]
                      : (["cancelled"] as Action[])
                    ).map((value) => {
                      const intent = value as Action;
                      return (
                        <Button
                          key={intent}
                          size="sm"
                          variant="outline"
                          disabled={busy}
                          onClick={() => setConfirm({ intent, id: r.id })}
                        >
                          {actions[intent]}
                        </Button>
                      );
                    })
                  )}
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </CardBody>
  );
}
