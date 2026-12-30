"use client";

import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Alert } from "@/components/ui/feedback";
import { FormField } from "@/components/ui/form-field";
import { Input, Textarea } from "@/components/ui/input";
import { Modal } from "@/components/ui/overlay";
import { Select, type Option } from "@/components/ui/select";
import { useAction } from "@/hooks/use-action";
import { formatDate } from "@/lib/utils";
import { changeSubscription } from "./actions";
import { mainSubscriptionAction, subscriptionActionHelp } from "./subscription-action-help";
import { commercialCopy } from "./commercial-copy";

type Action =
  | "activate"
  | "renew"
  | "start_trial"
  | "new_subscription"
  | "change_package"
  | "update_limits"
  | "suspend"
  | "reactivate"
  | "expire"
  | "cancel"
  | "cancel_scheduled_change";
type Fields = {
  months: string;
  billing_cycle: string;
  price: string;
  days: string;
  package_version_id: string;
  effective: string;
  user_limit: string;
  storage_limit_mb: string;
  grace_period_days: string;
  reason: string;
};
const baseFields = (cycle: string): Fields => ({
  months: cycle === "annual" ? "12" : "1",
  billing_cycle: cycle === "annual" ? "annual" : "monthly",
  price: "",
  days: "14",
  package_version_id: "",
  effective: "now",
  user_limit: "",
  storage_limit_mb: "",
  grace_period_days: "",
  reason: "",
});

export function SubscriptionActions({
  orgId,
  status,
  versions,
  scheduled,
  currentVersionId,
  currentCycle,
  hasPeriodEnd,
  orgName,
  trialEndsAt,
}: {
  orgId: string;
  orgName: string;
  trialEndsAt?: string | null;
  status: string;
  versions: (Option & { monthly: number | null; annual: number | null })[];
  scheduled: boolean;
  currentVersionId?: string;
  currentCycle: string;
  hasPeriodEnd: boolean;
}) {
  const locale = useLocale();
  const c = commercialCopy(locale);
  const t = useTranslations("admin");
  const tc = useTranslations("common");
  const { run, pending } = useAction();
  const [open, setOpen] = useState<Action | null>(null);
  const [f, setF] = useState(() => baseFields(currentCycle));
  const [errors, setErrors] = useState<Partial<Record<keyof Fields, string>>>({});
  const otherVersions = versions.filter((v) => v.value !== currentVersionId);
  const set = (k: keyof Fields, v: string) => {
    setF((prev) => ({ ...prev, [k]: v, ...(k === "billing_cycle" ? { months: v === "annual" ? "12" : "1" } : {}) }));
    setErrors((prev) => ({ ...prev, [k]: undefined }));
  };
  const actions: { key: Action; label: string; show: boolean; warning?: string; disabled?: boolean }[] = [
    {
      key: "new_subscription",
      label: c.newSubscription,
      show: ["cancelled", "expired"].includes(status),
      disabled: !versions.length,
    },
    { key: "activate", label: t("activate"), show: ["trialing", "grace", "expired", "suspended"].includes(status) },
    {
      key: "start_trial",
      label: status === "trialing" ? t("extendTrial") : t("startTrial"),
      show: ["expired", "cancelled", "trialing"].includes(status),
    },
    { key: "renew", label: t("renew"), show: ["active", "grace", "expired"].includes(status) },
    { key: "change_package", label: t("changePackage"), show: status !== "cancelled", disabled: !otherVersions.length },
    { key: "update_limits", label: t("limits"), show: status !== "cancelled" },
    { key: "reactivate", label: t("reactivate"), show: status === "suspended" },
    {
      key: "cancel_scheduled_change",
      label: tc("cancel") + " · " + t("scheduledChange"),
      show: scheduled,
      warning: c.removeScheduledHelp,
    },
    {
      key: "suspend",
      label: t("suspend"),
      show: ["trialing", "active", "grace"].includes(status),
      warning: c.suspendHelp,
    },
    {
      key: "expire",
      label: t("expire"),
      show: ["trialing", "active", "grace"].includes(status),
      warning: c.expireHelp,
    },
    { key: "cancel", label: t("cancelSubscription"), show: status !== "cancelled", warning: c.cancelHelp },
  ];
  const helps = subscriptionActionHelp(locale);
  const main = actions.find((a) => a.show && a.key === mainSubscriptionAction(status));
  const current = actions.find((a) => a.key === open);
  const packageOptions = open === "change_package" ? otherVersions : versions;
  const picked = packageOptions.find((v) => v.value === f.package_version_id);
  const selectedCycle = open === "change_package" ? currentCycle : f.billing_cycle;
  const defaultPrice =
    selectedCycle === "annual" ? picked?.annual : selectedCycle === "monthly" ? picked?.monthly : null;
  const openAction = (key: Action) => {
    setF(baseFields(currentCycle));
    setErrors({});
    setOpen(key);
  };
  const duration = open === "activate" || open === "renew" || open === "new_subscription";
  const tier = open === "activate" || open === "new_subscription";
  const trial = open === "start_trial";
  const choosePkg = open === "new_subscription" || open === "change_package";
  const reason = open === "cancel" || open === "suspend" || open === "expire";
  const price = open === "activate" || open === "renew" || open === "change_package" || open === "new_subscription";
  const limits = open === "update_limits";
  const trialDays = Number(f.days);
  const [openedAt] = useState(() => Date.now());
  const trialHint =
    Number.isInteger(trialDays) && trialDays >= 1 && trialDays <= 365
      ? t("trialHint", { date: formatDate(new Date(openedAt + trialDays * 86_400_000).toISOString(), locale) })
      : t("allowedRange", { min: 1, max: 365 });
  const trialEarlier =
    status === "trialing" &&
    Boolean(trialEndsAt) &&
    Boolean(trialHint) &&
    openedAt + trialDays * 86_400_000 < Date.parse(trialEndsAt!) - 86_400_000;
  const trialNow = status === "trialing" && trialEndsAt ? formatDate(trialEndsAt, locale) : null;
  const numberField = (k: keyof Fields, label: string, min: number, max?: number, step = 1, hint?: string) => (
    <FormField label={label} error={errors[k]} hint={hint}>
      <Input type="number" min={min} max={max} step={step} value={f[k]} onChange={(e) => set(k, e.target.value)} />
    </FormField>
  );
  const submit = () => {
    if (!open) return;
    const invalid: Partial<Record<keyof Fields, string>> = {};
    const number = (k: keyof Fields, min: number, max: number, required: boolean, integer = true) => {
      if (!f[k].trim() && !required) return;
      const n = Number(f[k]);
      if (!f[k].trim() || !Number.isFinite(n) || n < min || n > max || (integer && !Number.isInteger(n)))
        invalid[k] = max > 100000 ? c.numberError : t("allowedRange", { min, max });
    };
    if (duration) number("months", 1, 36, true);
    if (trial) number("days", 1, 365, true);
    if (price)
      number("price", 0, 999999999999, open === "new_subscription" && Boolean(picked) && defaultPrice == null, false);
    if (limits) {
      number("user_limit", 1, 100000, false);
      number("storage_limit_mb", 1, 10000000, false);
      number("grace_period_days", 0, 90, false);
    }
    if (choosePkg && !packageOptions.some((p) => p.value === f.package_version_id))
      invalid.package_version_id = c.selectVersion;
    if (open === "cancel" && !f.reason.trim()) invalid.reason = c.reasonError;
    if (Object.keys(invalid).length) {
      setErrors(invalid);
      return;
    }
    const payload: Record<string, unknown> = {};
    if (duration) payload.months = f.months;
    if (tier) payload.billing_cycle = f.billing_cycle;
    if (trial) payload.days = f.days;
    if (choosePkg) payload.package_version_id = f.package_version_id;
    if (open === "change_package") payload.effective = hasPeriodEnd ? f.effective : "now";
    if (price) payload.price = f.price || (choosePkg ? defaultPrice : undefined);
    if (reason) payload.reason = f.reason.trim();
    if (limits) {
      payload.user_limit = f.user_limit;
      payload.storage_limit_mb = f.storage_limit_mb;
      payload.grace_period_days = f.grace_period_days;
    }
    void run(() => changeSubscription(orgId, open, payload), { onSuccess: () => setOpen(null) });
  };
  const button = (a: (typeof actions)[number], variant: "primary" | "outline" | "danger-outline") => (
    <Button
      size={variant === "primary" ? "md" : "sm"}
      variant={variant}
      className="shrink-0"
      disabled={a.disabled || pending}
      title={a.disabled ? c.packageRequired : undefined}
      onClick={() => openAction(a.key)}
    >
      {a.label}
    </Button>
  );
  const rows = (warnings: boolean) => (
    <ul className="divide-y divide-border">
      {actions
        .filter((a) => a.show && a !== main && Boolean(a.warning) === warnings)
        .map((a) => (
          <li key={a.key} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-3">
            <p className="min-w-0 flex-1 basis-48 text-13 text-muted">{helps[a.key]}</p>
            {button(a, warnings ? "danger-outline" : "outline")}
          </li>
        ))}
    </ul>
  );
  return (
    <div className="space-y-4">
      {main ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-primary/20 bg-primary-soft p-4">
          <p className="min-w-0 flex-1 basis-56 text-sm">{helps[main.key]}</p>
          {button(main, "primary")}
        </div>
      ) : null}
      {rows(false)}
      {!versions.length ? <p className="text-xs text-muted">{c.packageRequired}</p> : null}
      {actions.some((a) => a.show && a.warning) ? (
        <details className="border-t border-border pt-3">
          <summary className="cursor-pointer text-sm font-medium text-muted">{c.dangerZone}</summary>
          {rows(true)}
        </details>
      ) : null}
      <Modal
        open={open !== null}
        onOpenChange={(o) => {
          if (!o && !pending) setOpen(null);
        }}
        title={current ? t("orgStatusTitle", { action: current.label, name: orgName }) : ""}
        description={(open && helps[open]) || c.subscriptionActionHelp}
        size="sm"
        footer={
          <>
            <Button variant="outline" disabled={pending} onClick={() => setOpen(null)}>
              {tc("cancel")}
            </Button>
            <Button variant={current?.warning ? "danger" : "primary"} loading={pending} onClick={submit}>
              {current?.label ?? tc("confirm")}
            </Button>
          </>
        }
      >
        <div className="grid gap-3">
          {current?.warning ? <Alert tone="warning">{current.warning}</Alert> : null}
          {choosePkg ? (
            <FormField label={t("orgWizard.package")} error={errors.package_version_id}>
              <Select
                value={f.package_version_id}
                onChange={(e) => set("package_version_id", e.target.value)}
                options={[{ value: "", label: c.selectVersion }, ...packageOptions]}
              />
            </FormField>
          ) : null}
          {tier ? (
            <FormField label={c.billingCycle}>
              <Select
                value={f.billing_cycle}
                onChange={(e) => set("billing_cycle", e.target.value)}
                options={[
                  { value: "monthly", label: c.monthly },
                  { value: "annual", label: c.annual },
                ]}
              />
            </FormField>
          ) : null}
          {duration ? numberField("months", t("months"), 1, 36) : null}
          {trial && trialNow ? <p className="text-sm text-muted">{t("trialNow", { date: trialNow })}</p> : null}
          {trial ? numberField("days", t("trialDays"), 1, 365, 1, trialHint) : null}
          {trial && trialEarlier ? <Alert tone="warning">{t("trialEarlier")}</Alert> : null}
          {price ? numberField("price", t("orgWizard.customPrice"), 0, 999999999999, 0.01, c.customPriceHint) : null}
          {open === "change_package" && hasPeriodEnd ? (
            <FormField label={t("effective")}>
              <Select
                value={f.effective}
                onChange={(e) => set("effective", e.target.value)}
                options={[
                  { value: "now", label: t("effectiveNow") },
                  { value: "period_end", label: t("effectivePeriodEnd") },
                ]}
              />
            </FormField>
          ) : null}
          {limits ? (
            <>
              {numberField("user_limit", t("userLimit"), 1, 100000)}
              {numberField("storage_limit_mb", t("storageLimit"), 1, 10000000)}
              {numberField("grace_period_days", t("gracePeriod"), 0, 90)}
            </>
          ) : null}
          {reason ? (
            <FormField label={tc("reason")} error={errors.reason} required={open === "cancel"}>
              <Textarea rows={3} maxLength={500} value={f.reason} onChange={(e) => set("reason", e.target.value)} />
            </FormField>
          ) : null}
        </div>
      </Modal>
    </div>
  );
}
