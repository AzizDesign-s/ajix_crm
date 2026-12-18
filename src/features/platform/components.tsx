"use client";

import { Plus, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Checkbox, Switch } from "@/components/ui/controls";
import { Alert } from "@/components/ui/feedback";
import { FormField } from "@/components/ui/form-field";
import { Input, Textarea } from "@/components/ui/input";
import { Modal } from "@/components/ui/overlay";
import { Select, type Option } from "@/components/ui/select";
import { useAction } from "@/hooks/use-action";
import { useLocalePath } from "@/hooks/use-locale-path";
import { useRouter } from "@/i18n/navigation";
import { requestCustomerAccess } from "@/features/support/actions";
import { computeInvoice } from "@/lib/money";
import { isoDatePlusDays } from "@/lib/utils";
import {
  addCredit,
  changeSubscription,
  createFeatureFlag,
  deleteAnnouncement,
  invitePlatformUser,
  provisionOrganization,
  purgeOrganization,
  recordPayment,
  resendOwnerInvite,
  retryJob,
  savePlatformSetting,
  saveInvoice,
  savePackageVersion,
  setAnnouncementPublished,
  setEntitlement,
  setFeatureFlag,
  setInvoiceStatus,
  setOrganizationStatus,
  updateModuleRegistry,
  updatePlatformUser,
} from "./actions";

/* --------------------------- Invitation link box -------------------------- */

export function InviteLinkNotice({ link, emailed }: { link: string; emailed: boolean }) {
  const tc = useTranslations("common");
  const t = useTranslations("team");
  return (
    <Alert tone={emailed ? "success" : "warning"} title={emailed ? t("inviteEmailed") : t("inviteLink")}>
      <div className="mt-2 flex gap-2">
        <Input readOnly value={link} dir="ltr" className="font-mono text-xs" aria-label={t("inviteLink")} />
        <Button
          variant="outline"
          size="sm"
          onClick={() => {
            void navigator.clipboard.writeText(link);
            toast.success(tc("copied"));
          }}
        >
          {tc("copy")}
        </Button>
      </div>
    </Alert>
  );
}

/* -------------------------- Organization wizard --------------------------- */

type VersionOption = {
  id: string;
  label: string;
  currency: string;
  monthly: number | null;
  annual: number | null;
  optional: { key: string; name: string }[];
};

export function ProvisionWizard({
  versions,
  timezones,
  currencies,
}: {
  versions: VersionOption[];
  timezones: string[];
  currencies: string[];
}) {
  const t = useTranslations("admin.orgWizard");
  const tc = useTranslations("common");
  const lp = useLocalePath();
  const router = useRouter();
  const { run, pending } = useAction();
  const [step, setStep] = useState(0);
  const [invite, setInvite] = useState<{ id: string; link: string; emailed: boolean } | null>(null);
  const [v, setV] = useState<Record<string, string | string[]>>({
    name: "",
    slug: "",
    industry: "",
    contact_name: "",
    contact_email: "",
    contact_phone: "",
    city: "",
    country: "AE",
    timezone: "Asia/Dubai",
    currency: "AED",
    default_locale: "en",
    package_version_id: versions[0]?.id ?? "",
    mode: "trial",
    billing_cycle: "monthly",
    price: "",
    extra_modules: [],
    owner_email: "",
    owner_name: "",
  });
  const set = (k: string, val: string | string[]) => setV((s) => ({ ...s, [k]: val }));
  const version = versions.find((x) => x.id === v.package_version_id);
  const steps = [t("step1"), t("step2"), t("step3"), t("step4")];
  const canNext = [
    String(v.name).trim().length >= 2 && /^[a-z0-9][a-z0-9-]{1,62}$/.test(String(v.slug)),
    Boolean(v.package_version_id),
    /^\S+@\S+\.\S+$/.test(String(v.owner_email)),
    true,
  ][step];

  if (invite)
    return (
      <Card>
        <CardBody className="space-y-4">
          <Alert tone="success">{t("provisioned")}</Alert>
          <InviteLinkNotice link={invite.link} emailed={invite.emailed} />
          <Button onClick={() => router.push(lp(`/admin/organizations/${invite.id}`))}>{tc("continue")}</Button>
        </CardBody>
      </Card>
    );

  return (
    <Card>
      <ol className="flex border-b border-border text-xs" aria-label="Steps">
        {steps.map((s, i) => (
          <li
            key={s}
            aria-current={i === step ? "step" : undefined}
            className={`flex-1 px-4 py-3 text-center ${i === step ? "border-b-2 border-primary font-semibold text-primary" : "text-muted"}`}
          >
            {i + 1}. {s}
          </li>
        ))}
      </ol>
      <CardBody className="space-y-4">
        {step === 0 ? (
          <div className="grid gap-3 sm:grid-cols-2">
            <FormField label={tc("name")} required>
              <Input
                value={String(v.name)}
                onChange={(e) => {
                  set("name", e.target.value);
                  if (!v.slug || String(v.slug) === slug(String(v.name))) set("slug", slug(e.target.value));
                }}
              />
            </FormField>
            <FormField label={t("slug")} required hint="a-z, 0-9, -">
              <Input dir="ltr" value={String(v.slug)} onChange={(e) => set("slug", e.target.value.toLowerCase())} />
            </FormField>
            <FormField label={t("industry")}>
              <Input value={String(v.industry)} onChange={(e) => set("industry", e.target.value)} />
            </FormField>
            <FormField label={tc("city")}>
              <Input value={String(v.city)} onChange={(e) => set("city", e.target.value)} />
            </FormField>
            <FormField label={tc("name")}>
              <Input
                value={String(v.contact_name)}
                onChange={(e) => set("contact_name", e.target.value)}
                placeholder={t("contactPerson")}
              />
            </FormField>
            <FormField label={tc("email")}>
              <Input
                type="email"
                value={String(v.contact_email)}
                onChange={(e) => set("contact_email", e.target.value)}
              />
            </FormField>
            <FormField label={tc("phone")}>
              <Input
                type="tel"
                value={String(v.contact_phone)}
                onChange={(e) => set("contact_phone", e.target.value)}
              />
            </FormField>
            <FormField label={t("timezone")}>
              <Select
                value={String(v.timezone)}
                onChange={(e) => set("timezone", e.target.value)}
                options={timezones.map((z) => ({ value: z, label: z }))}
              />
            </FormField>
            <FormField label={tc("currency")}>
              <Select
                value={String(v.currency)}
                onChange={(e) => set("currency", e.target.value)}
                options={currencies.map((c) => ({ value: c, label: c }))}
              />
            </FormField>
            <FormField label={t("language")}>
              <Select
                value={String(v.default_locale)}
                onChange={(e) => set("default_locale", e.target.value)}
                options={[
                  { value: "en", label: "English" },
                  { value: "ar", label: "العربية" },
                ]}
              />
            </FormField>
          </div>
        ) : null}
        {step === 1 ? (
          <div className="grid gap-3 sm:grid-cols-2">
            {versions.length === 0 ? (
              <Alert tone="warning" className="sm:col-span-2">
                {t("noVersions")}
              </Alert>
            ) : null}
            <FormField label={t("package")} required className="sm:col-span-2">
              <Select
                value={String(v.package_version_id)}
                onChange={(e) => {
                  set("package_version_id", e.target.value);
                  set("extra_modules", []);
                }}
                options={versions.map((x) => ({ value: x.id, label: x.label }))}
              />
            </FormField>
            <FormField label={t("mode")}>
              <Select
                value={String(v.mode)}
                onChange={(e) => set("mode", e.target.value)}
                options={[
                  { value: "trial", label: t("modeTrial") },
                  { value: "active", label: t("modeActive") },
                ]}
              />
            </FormField>
            <FormField label={t("billingCycle")}>
              <Select
                value={String(v.billing_cycle)}
                onChange={(e) => set("billing_cycle", e.target.value)}
                options={[
                  { value: "monthly", label: t("monthly") },
                  { value: "annual", label: t("annual") },
                ]}
              />
            </FormField>
            <FormField
              label={t("customPrice")}
              className="sm:col-span-2"
              hint={
                version
                  ? `${version.currency} ${v.billing_cycle === "annual" ? (version.annual ?? "—") : (version.monthly ?? "—")}`
                  : undefined
              }
            >
              <Input
                type="number"
                min="0"
                step="0.01"
                value={String(v.price)}
                onChange={(e) => set("price", e.target.value)}
              />
            </FormField>
            {version?.optional.length ? (
              <fieldset className="sm:col-span-2">
                <legend className="mb-2 text-sm font-medium">{t("optionalModules")}</legend>
                <div className="flex flex-wrap gap-4">
                  {version.optional.map((m) => (
                    <Checkbox
                      key={m.key}
                      label={m.name}
                      checked={(v.extra_modules as string[]).includes(m.key)}
                      onCheckedChange={(c: boolean | "indeterminate") =>
                        set(
                          "extra_modules",
                          c === true
                            ? [...(v.extra_modules as string[]), m.key]
                            : (v.extra_modules as string[]).filter((k) => k !== m.key),
                        )
                      }
                    />
                  ))}
                </div>
              </fieldset>
            ) : null}
          </div>
        ) : null}
        {step === 2 ? (
          <div className="grid gap-3 sm:grid-cols-2">
            <FormField label={t("adminEmail")} required>
              <Input type="email" value={String(v.owner_email)} onChange={(e) => set("owner_email", e.target.value)} />
            </FormField>
            <FormField label={t("adminName")}>
              <Input value={String(v.owner_name)} onChange={(e) => set("owner_name", e.target.value)} />
            </FormField>
          </div>
        ) : null}
        {step === 3 ? (
          <dl className="grid gap-2 text-sm sm:grid-cols-2">
            {[
              [tc("name"), v.name],
              [t("slug"), v.slug],
              [t("package"), version?.label],
              [t("mode"), v.mode === "trial" ? t("modeTrial") : t("modeActive")],
              [t("billingCycle"), v.billing_cycle],
              [t("customPrice"), v.price || "—"],
              [t("optionalModules"), (v.extra_modules as string[]).join(", ") || "—"],
              [t("adminEmail"), v.owner_email],
            ].map(([k, val]) => (
              <div key={String(k)} className="flex justify-between gap-3 rounded-md bg-surface-muted px-3 py-2">
                <dt className="text-muted">{k}</dt>
                <dd className="font-medium">{String(val ?? "")}</dd>
              </div>
            ))}
          </dl>
        ) : null}
        <div className="flex justify-between">
          <Button variant="outline" disabled={step === 0} onClick={() => setStep((s) => s - 1)}>
            {tc("back")}
          </Button>
          {step < 3 ? (
            <Button disabled={!canNext} onClick={() => setStep((s) => s + 1)}>
              {tc("next")}
            </Button>
          ) : (
            <Button
              loading={pending}
              onClick={() =>
                void run(() => provisionOrganization({ ...v, price: v.price === "" ? undefined : v.price }), {
                  refresh: false,
                  onSuccess: (d) => setInvite({ id: d.id, link: d.inviteLink, emailed: d.emailed }),
                })
              }
            >
              {tc("create")}
            </Button>
          )}
        </div>
      </CardBody>
    </Card>
  );
}

function slug(s: string) {
  return s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
}

/* ---------------------------- Organization admin --------------------------- */

export function OrgStatusControls({
  orgId,
  status,
  slug: orgSlug,
  canDelete,
}: {
  orgId: string;
  status: string;
  slug: string;
  canDelete: boolean;
}) {
  const t = useTranslations("admin");
  const tc = useTranslations("common");
  const { run, pending } = useAction();
  const [target, setTarget] = useState<string | null>(null);
  const [reason, setReason] = useState("");
  const [confirm, setConfirm] = useState("");
  const [purgeOpen, setPurgeOpen] = useState(false);
  const options = [
    status !== "active" && { key: "active", label: t("reactivate") },
    status === "active" && { key: "suspended", label: t("suspend") },
    status !== "archived" && status !== "offboarding" && { key: "archived", label: t("archive") },
    status !== "offboarding" && { key: "offboarding", label: t("offboard") },
  ].filter(Boolean) as { key: string; label: string }[];
  return (
    <div className="flex flex-wrap gap-2">
      {options.map((o) => (
        <Button
          key={o.key}
          size="sm"
          variant={o.key === "active" ? "primary" : "outline"}
          onClick={() => {
            setTarget(o.key);
            setReason("");
          }}
        >
          {o.label}
        </Button>
      ))}
      {status === "offboarding" && canDelete ? (
        <Button size="sm" variant="danger" onClick={() => setPurgeOpen(true)}>
          {t("purge")}
        </Button>
      ) : null}
      <Modal
        open={target !== null}
        onOpenChange={(o) => !o && setTarget(null)}
        title={options.find((o) => o.key === target)?.label ?? ""}
        size="sm"
        footer={
          <>
            <Button variant="outline" onClick={() => setTarget(null)}>
              {tc("cancel")}
            </Button>
            <Button
              loading={pending}
              disabled={target !== "active" && reason.trim().length < 3}
              onClick={() =>
                void run(() => setOrganizationStatus(orgId, target!, reason), { onSuccess: () => setTarget(null) })
              }
            >
              {tc("confirm")}
            </Button>
          </>
        }
      >
        <FormField label={tc("reason")} required={target !== "active"}>
          <Textarea rows={3} value={reason} onChange={(e) => setReason(e.target.value)} />
        </FormField>
      </Modal>
      <Modal
        open={purgeOpen}
        onOpenChange={setPurgeOpen}
        title={t("purge")}
        size="sm"
        footer={
          <>
            <Button variant="outline" onClick={() => setPurgeOpen(false)}>
              {tc("cancel")}
            </Button>
            <Button
              variant="danger"
              loading={pending}
              disabled={confirm !== orgSlug}
              onClick={() =>
                void run(() => purgeOrganization(orgId, confirm), { onSuccess: () => setPurgeOpen(false) })
              }
            >
              {t("purge")}
            </Button>
          </>
        }
      >
        <p className="mb-3 text-sm text-muted">{t("purgeHint")}</p>
        <Input
          dir="ltr"
          value={confirm}
          onChange={(e) => setConfirm(e.target.value)}
          placeholder={orgSlug}
          aria-label={t("purge")}
        />
      </Modal>
    </div>
  );
}

export function SubscriptionActions({
  orgId,
  status,
  versions,
  scheduled,
}: {
  orgId: string;
  status: string | null;
  versions: Option[];
  scheduled: boolean;
}) {
  const t = useTranslations("admin");
  const tc = useTranslations("common");
  const { run, pending } = useAction();
  const [open, setOpen] = useState<string | null>(null);
  const [f, setF] = useState<Record<string, string>>({
    months: "1",
    billing_cycle: "monthly",
    price: "",
    days: "14",
    package_version_id: versions[0]?.value ?? "",
    effective: "now",
    user_limit: "",
    storage_limit_mb: "",
    grace_period_days: "",
    reason: "",
  });
  const set = (k: string, v: string) => setF((s) => ({ ...s, [k]: v }));
  const acts: { key: string; label: string; show: boolean }[] = [
    { key: "new_subscription", label: t("startTrial"), show: status === null },
    {
      key: "activate",
      label: t("activate"),
      show: ["trialing", "grace", "expired", "suspended"].includes(status ?? ""),
    },
    { key: "start_trial", label: t("startTrial"), show: ["expired", "cancelled", "trialing"].includes(status ?? "") },
    { key: "renew", label: t("renew"), show: ["active", "grace", "expired"].includes(status ?? "") },
    { key: "change_package", label: t("changePackage"), show: status !== null && status !== "cancelled" },
    { key: "update_limits", label: t("limits"), show: status !== null },
    { key: "suspend", label: t("suspend"), show: ["trialing", "active", "grace"].includes(status ?? "") },
    { key: "reactivate", label: t("reactivate"), show: status === "suspended" },
    { key: "expire", label: t("expire"), show: ["trialing", "active", "grace"].includes(status ?? "") },
    { key: "cancel", label: t("cancelSubscription"), show: status !== null && status !== "cancelled" },
    { key: "cancel_scheduled_change", label: `${tc("cancel")} · ${t("scheduledChange")}`, show: scheduled },
  ];
  const payloadFor = (a: string): Record<string, unknown> => {
    switch (a) {
      case "activate":
        return { months: f.months, billing_cycle: f.billing_cycle, price: f.price };
      case "renew":
        return { months: f.months, price: f.price };
      case "start_trial":
        return { days: f.days };
      case "new_subscription":
        return { package_version_id: f.package_version_id, days: f.days };
      case "change_package":
        return { package_version_id: f.package_version_id, effective: f.effective, price: f.price };
      case "update_limits":
        return {
          user_limit: f.user_limit,
          storage_limit_mb: f.storage_limit_mb,
          grace_period_days: f.grace_period_days,
        };
      case "cancel":
      case "suspend":
      case "expire":
        return { reason: f.reason };
      default:
        return {};
    }
  };
  return (
    <div className="flex flex-wrap gap-2">
      {acts
        .filter((a) => a.show)
        .map((a) => (
          <Button key={a.key} size="sm" variant="outline" onClick={() => setOpen(a.key)}>
            {a.label}
          </Button>
        ))}
      <Modal
        open={open !== null}
        onOpenChange={(o) => !o && setOpen(null)}
        title={acts.find((a) => a.key === open)?.label ?? ""}
        size="sm"
        footer={
          <>
            <Button variant="outline" onClick={() => setOpen(null)}>
              {tc("cancel")}
            </Button>
            <Button
              loading={pending}
              onClick={() =>
                void run(() => changeSubscription(orgId, open!, payloadFor(open!)), { onSuccess: () => setOpen(null) })
              }
            >
              {tc("confirm")}
            </Button>
          </>
        }
      >
        <div className="grid gap-3">
          {open === "activate" || open === "renew" ? (
            <FormField label={t("months")}>
              <Input type="number" min="1" max="36" value={f.months} onChange={(e) => set("months", e.target.value)} />
            </FormField>
          ) : null}
          {open === "activate" ? (
            <FormField label={t("orgWizard.billingCycle")}>
              <Select
                value={f.billing_cycle}
                onChange={(e) => set("billing_cycle", e.target.value)}
                options={[
                  { value: "monthly", label: t("orgWizard.monthly") },
                  { value: "annual", label: t("orgWizard.annual") },
                ]}
              />
            </FormField>
          ) : null}
          {open === "activate" || open === "renew" || open === "change_package" ? (
            <FormField label={t("orgWizard.customPrice")}>
              <Input type="number" min="0" step="0.01" value={f.price} onChange={(e) => set("price", e.target.value)} />
            </FormField>
          ) : null}
          {open === "start_trial" || open === "new_subscription" ? (
            <FormField label={t("trialDays")}>
              <Input type="number" min="1" max="365" value={f.days} onChange={(e) => set("days", e.target.value)} />
            </FormField>
          ) : null}
          {open === "change_package" || open === "new_subscription" ? (
            <FormField label={t("orgWizard.package")}>
              <Select
                value={f.package_version_id}
                onChange={(e) => set("package_version_id", e.target.value)}
                options={versions}
              />
            </FormField>
          ) : null}
          {open === "change_package" ? (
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
          {open === "update_limits" ? (
            <>
              <FormField label={t("userLimit")}>
                <Input type="number" min="1" value={f.user_limit} onChange={(e) => set("user_limit", e.target.value)} />
              </FormField>
              <FormField label={t("storageLimit")}>
                <Input
                  type="number"
                  min="1"
                  value={f.storage_limit_mb}
                  onChange={(e) => set("storage_limit_mb", e.target.value)}
                />
              </FormField>
              <FormField label={t("gracePeriod")}>
                <Input
                  type="number"
                  min="0"
                  max="90"
                  value={f.grace_period_days}
                  onChange={(e) => set("grace_period_days", e.target.value)}
                />
              </FormField>
            </>
          ) : null}
          {open === "cancel" || open === "suspend" || open === "expire" ? (
            <FormField label={tc("reason")} required={open === "cancel"}>
              <Textarea rows={3} value={f.reason} onChange={(e) => set("reason", e.target.value)} />
            </FormField>
          ) : null}
        </div>
      </Modal>
    </div>
  );
}

export function EntitlementSelect({
  orgId,
  moduleKey,
  value,
  disabled,
}: {
  orgId: string;
  moduleKey: string;
  value: "grant" | "revoke" | null;
  disabled: boolean;
}) {
  const t = useTranslations("admin");
  const { run, pending } = useAction();
  return (
    <Select
      className="w-44"
      disabled={disabled || pending}
      value={value ?? "clear"}
      aria-label={`${t("entitlements")} ${moduleKey}`}
      onChange={(e) => void run(() => setEntitlement(orgId, moduleKey, e.target.value))}
      options={[
        { value: "clear", label: t("clearOverride") },
        { value: "grant", label: t("grant") },
        { value: "revoke", label: t("revoke") },
      ]}
    />
  );
}

export function ResendOwnerInvite({ orgId, defaultEmail }: { orgId: string; defaultEmail: string }) {
  const t = useTranslations("team");
  const { run, pending } = useAction();
  const [email, setEmail] = useState(defaultEmail);
  const [result, setResult] = useState<{ link: string; emailed: boolean } | null>(null);
  return (
    <div className="space-y-3">
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          void run(() => resendOwnerInvite(orgId, email), {
            refresh: false,
            onSuccess: (d) => setResult({ link: d.inviteLink, emailed: d.emailed }),
          });
        }}
      >
        <Input
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          required
          aria-label={t("inviteLink")}
        />
        <Button type="submit" variant="outline" loading={pending}>
          {t("invite")}
        </Button>
      </form>
      {result ? <InviteLinkNotice link={result.link} emailed={result.emailed} /> : null}
    </div>
  );
}

/* ------------------------------- Packages --------------------------------- */

export function PackageVersionEditor({
  packageId,
  draft,
  modules,
  currencies,
}: {
  packageId: string;
  draft: {
    id: string;
    currency: string;
    monthly_price: number | null;
    annual_price: number | null;
    user_limit: number | null;
    storage_limit_mb: number | null;
    trial_days: number;
    notes: string | null;
    modules: Record<string, string>;
  } | null;
  modules: { key: string; name: string; category: string }[];
  currencies: string[];
}) {
  const t = useTranslations("admin");
  const tc = useTranslations("common");
  const { run, pending } = useAction();
  const [mods, setMods] = useState<Record<string, string>>(() =>
    Object.fromEntries(
      modules.map((m) => [m.key, draft?.modules[m.key] ?? (m.category === "system" ? "included" : "none")]),
    ),
  );
  const submit = (form: HTMLFormElement, publish: boolean) => {
    const f = new FormData(form);
    void run(() =>
      savePackageVersion(
        packageId,
        {
          currency: f.get("currency"),
          monthly_price: f.get("monthly_price"),
          annual_price: f.get("annual_price"),
          user_limit: f.get("user_limit"),
          storage_limit_mb: f.get("storage_limit_mb"),
          trial_days: f.get("trial_days"),
          notes: f.get("notes"),
          modules: mods,
          publish,
        },
        draft?.id,
      ),
    );
  };
  return (
    <Card>
      <CardHeader title={draft ? `${t("draftVersion")}` : t("newVersion")} description={t("versionImmutable")} />
      <form
        onSubmit={(e) => {
          e.preventDefault();
          submit(e.currentTarget, false);
        }}
      >
        <CardBody className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-3">
            <FormField label={tc("currency")}>
              <Select
                name="currency"
                defaultValue={draft?.currency ?? "AED"}
                options={currencies.map((c) => ({ value: c, label: c }))}
              />
            </FormField>
            <FormField label={t("monthlyPrice")}>
              <Input name="monthly_price" type="number" step="0.01" min="0" defaultValue={draft?.monthly_price ?? ""} />
            </FormField>
            <FormField label={t("annualPrice")}>
              <Input name="annual_price" type="number" step="0.01" min="0" defaultValue={draft?.annual_price ?? ""} />
            </FormField>
            <FormField label={t("userLimit")}>
              <Input name="user_limit" type="number" min="1" defaultValue={draft?.user_limit ?? ""} />
            </FormField>
            <FormField label={t("storageLimit")}>
              <Input name="storage_limit_mb" type="number" min="1" defaultValue={draft?.storage_limit_mb ?? ""} />
            </FormField>
            <FormField label={t("trialDays")}>
              <Input name="trial_days" type="number" min="0" max="365" defaultValue={draft?.trial_days ?? 14} />
            </FormField>
            <FormField label={tc("notes")} className="sm:col-span-3">
              <Textarea name="notes" rows={2} defaultValue={draft?.notes ?? ""} />
            </FormField>
          </div>
          <div className="divide-y divide-border rounded-lg border border-border">
            {modules.map((m) => (
              <div key={m.key} className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
                <span>
                  {m.name} <Badge>{m.category}</Badge>
                </span>
                <Select
                  className="w-40"
                  disabled={m.category === "system"}
                  value={mods[m.key]}
                  onChange={(e) => setMods((s) => ({ ...s, [m.key]: e.target.value }))}
                  aria-label={m.name}
                  options={[
                    { value: "included", label: t("included") },
                    { value: "optional", label: t("optionalModule") },
                    { value: "none", label: t("notIncluded") },
                  ]}
                />
              </div>
            ))}
          </div>
          <div className="flex justify-end gap-2">
            <Button type="submit" variant="outline" loading={pending}>
              {tc("save")}
            </Button>
            <Button
              type="button"
              loading={pending}
              onClick={(e) => window.confirm(t("versionImmutable")) && submit(e.currentTarget.form!, true)}
            >
              {t("publish")}
            </Button>
          </div>
        </CardBody>
      </form>
    </Card>
  );
}

export function ModuleAvailabilityToggle({
  moduleKey,
  available,
  disabled,
}: {
  moduleKey: string;
  available: boolean;
  disabled: boolean;
}) {
  const { run, pending } = useAction();
  return (
    <Switch
      checked={available}
      disabled={disabled || pending}
      onCheckedChange={(v) => void run(() => updateModuleRegistry(moduleKey, { is_available: v }))}
      aria-label={moduleKey}
    />
  );
}

/* -------------------------------- Billing --------------------------------- */

type Line = { description: string; quantity: string; unit_price: string; discount_amount: string; tax_rate: string };

export function InvoiceBuilder({
  organizations,
  defaultOrg,
}: {
  organizations: (Option & { currency: string })[];
  defaultOrg?: string;
}) {
  const t = useTranslations("admin");
  const tc = useTranslations("common");
  const tq = useTranslations("quotations");
  const router = useRouter();
  const lp = useLocalePath();
  const { run, pending } = useAction();
  const [org, setOrg] = useState(defaultOrg ?? organizations[0]?.value ?? "");
  const currency = organizations.find((o) => o.value === org)?.currency ?? "AED";
  const [dates, setDates] = useState(() => ({
    issue_date: isoDatePlusDays(0),
    due_date: isoDatePlusDays(14),
    notes: "",
  }));
  const [lines, setLines] = useState<Line[]>([
    { description: "", quantity: "1", unit_price: "0", discount_amount: "0", tax_rate: "5" },
  ]);
  const totals = useMemo(() => {
    try {
      return computeInvoice(
        lines.map((l) => ({
          quantity: l.quantity || "0",
          unitPrice: l.unit_price || "0",
          discountAmount: l.discount_amount || "0",
          taxRate: l.tax_rate || "0",
        })),
      );
    } catch {
      return null;
    }
  }, [lines]);
  const setLine = (i: number, k: keyof Line, v: string) =>
    setLines((s) => s.map((l, j) => (j === i ? { ...l, [k]: v } : l)));
  const submit = (issue: boolean) =>
    void run(() => saveInvoice({ organization_id: org, currency, ...dates, issue, items: lines }), {
      onSuccess: (d) => router.push(lp(`/admin/billing/${d.id}`)),
    });
  return (
    <Card>
      <CardBody className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-3">
          <FormField label={t("organization")} required>
            <Select value={org} onChange={(e) => setOrg(e.target.value)} options={organizations} />
          </FormField>
          <FormField label={tq("issueDate")}>
            <Input
              type="date"
              value={dates.issue_date}
              onChange={(e) => setDates((d) => ({ ...d, issue_date: e.target.value }))}
            />
          </FormField>
          <FormField label={t("dueDate")}>
            <Input
              type="date"
              value={dates.due_date}
              onChange={(e) => setDates((d) => ({ ...d, due_date: e.target.value }))}
            />
          </FormField>
        </div>
        <div className="space-y-2">
          {lines.map((l, i) => (
            <div key={i} className="grid gap-2 sm:grid-cols-[1fr_80px_120px_110px_80px_auto]">
              <Input
                placeholder={tc("description")}
                value={l.description}
                onChange={(e) => setLine(i, "description", e.target.value)}
                aria-label={tc("description")}
              />
              <Input
                type="number"
                min="0"
                step="any"
                value={l.quantity}
                onChange={(e) => setLine(i, "quantity", e.target.value)}
                aria-label={tq("quantity")}
              />
              <Input
                type="number"
                min="0"
                step="0.01"
                value={l.unit_price}
                onChange={(e) => setLine(i, "unit_price", e.target.value)}
                aria-label={tq("unitPrice")}
              />
              <Input
                type="number"
                min="0"
                step="0.01"
                value={l.discount_amount}
                onChange={(e) => setLine(i, "discount_amount", e.target.value)}
                aria-label={tq("discount")}
              />
              <Input
                type="number"
                min="0"
                max="100"
                step="0.01"
                value={l.tax_rate}
                onChange={(e) => setLine(i, "tax_rate", e.target.value)}
                aria-label={tq("tax")}
              />
              <Button
                variant="ghost"
                size="icon"
                disabled={lines.length === 1}
                aria-label={tc("remove")}
                onClick={() => setLines((s) => s.filter((_, j) => j !== i))}
              >
                <Trash2 />
              </Button>
            </div>
          ))}
          <Button
            variant="outline"
            size="sm"
            onClick={() =>
              setLines((s) => [
                ...s,
                { description: "", quantity: "1", unit_price: "0", discount_amount: "0", tax_rate: "5" },
              ])
            }
          >
            <Plus />
            {tq("addItem")}
          </Button>
        </div>
        <FormField label={tc("notes")}>
          <Textarea rows={2} value={dates.notes} onChange={(e) => setDates((d) => ({ ...d, notes: e.target.value }))} />
        </FormField>
        {totals ? (
          <dl className="ms-auto w-full max-w-xs space-y-1 text-sm">
            <div className="flex justify-between">
              <dt className="text-muted">{tq("subtotal")}</dt>
              <dd className="tabular">
                {currency} {totals.subtotal}
              </dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-muted">{tq("tax")}</dt>
              <dd className="tabular">
                {currency} {totals.tax}
              </dd>
            </div>
            <div className="flex justify-between font-semibold">
              <dt>{tc("total")}</dt>
              <dd className="tabular">
                {currency} {totals.total}
              </dd>
            </div>
          </dl>
        ) : null}
        <div className="flex justify-end gap-2">
          <Button variant="outline" loading={pending} disabled={!org} onClick={() => submit(false)}>
            {tc("save")}
          </Button>
          <Button loading={pending} disabled={!org} onClick={() => submit(true)}>
            {t("issue")}
          </Button>
        </div>
      </CardBody>
    </Card>
  );
}

export function InvoiceActions({
  invoiceId,
  status,
  balance,
  currency,
}: {
  invoiceId: string;
  status: string;
  balance: number;
  currency: string;
}) {
  const t = useTranslations("admin");
  const tc = useTranslations("common");
  const { run, pending } = useAction();
  const [open, setOpen] = useState<"pay" | "credit" | "void" | null>(null);
  const [f, setF] = useState({
    amount: String(balance),
    method: "bank_transfer",
    reference: "",
    paid_on: new Date().toISOString().slice(0, 10),
    notes: "",
    reason: "",
  });
  const set = (k: keyof typeof f, v: string) => setF((s) => ({ ...s, [k]: v }));
  const open_ = ["issued", "partially_paid", "overdue"].includes(status);
  return (
    <div className="flex flex-wrap gap-2">
      {status === "draft" ? (
        <Button size="sm" loading={pending} onClick={() => void run(() => setInvoiceStatus(invoiceId, "issue"))}>
          {t("issue")}
        </Button>
      ) : null}
      {open_ ? (
        <Button size="sm" onClick={() => setOpen("pay")}>
          {t("recordPayment")}
        </Button>
      ) : null}
      {open_ ? (
        <Button size="sm" variant="outline" onClick={() => setOpen("credit")}>
          {t("addCredit")}
        </Button>
      ) : null}
      {status !== "void" && status !== "paid" ? (
        <Button size="sm" variant="danger-outline" onClick={() => setOpen("void")}>
          {t("void")}
        </Button>
      ) : null}
      <Modal
        open={open !== null}
        onOpenChange={(o) => !o && setOpen(null)}
        size="sm"
        title={open === "pay" ? t("recordPayment") : open === "credit" ? t("addCredit") : t("void")}
        footer={
          <>
            <Button variant="outline" onClick={() => setOpen(null)}>
              {tc("cancel")}
            </Button>
            <Button
              loading={pending}
              variant={open === "void" ? "danger" : "primary"}
              onClick={() => {
                const done = { onSuccess: () => setOpen(null) };
                if (open === "pay") void run(() => recordPayment(invoiceId, f), done);
                else if (open === "credit") void run(() => addCredit(invoiceId, Number(f.amount), f.reason), done);
                else void run(() => setInvoiceStatus(invoiceId, "void", f.reason), done);
              }}
            >
              {tc("confirm")}
            </Button>
          </>
        }
      >
        <div className="grid gap-3">
          {open !== "void" ? (
            <FormField label={`${tc("amount")} (${currency}) · ${t("balanceDue")} ${balance.toFixed(2)}`}>
              <Input
                type="number"
                step="0.01"
                min="0.01"
                max={balance}
                value={f.amount}
                onChange={(e) => set("amount", e.target.value)}
              />
            </FormField>
          ) : null}
          {open === "pay" ? (
            <>
              <FormField label={t("paymentMethod")}>
                <Select
                  value={f.method}
                  onChange={(e) => set("method", e.target.value)}
                  options={["bank_transfer", "card", "cash", "cheque", "other"].map((m) => ({
                    value: m,
                    label: m.replace("_", " "),
                  }))}
                />
              </FormField>
              <FormField label={t("reference")}>
                <Input value={f.reference} onChange={(e) => set("reference", e.target.value)} />
              </FormField>
              <FormField label={t("paidOn")}>
                <Input type="date" value={f.paid_on} onChange={(e) => set("paid_on", e.target.value)} />
              </FormField>
            </>
          ) : (
            <FormField label={tc("reason")} required>
              <Textarea rows={3} value={f.reason} onChange={(e) => set("reason", e.target.value)} />
            </FormField>
          )}
        </div>
      </Modal>
    </div>
  );
}

/* ------------------------------ Staff & ops ------------------------------- */

export function PlatformUserControls({
  userId,
  roleId,
  status,
  mfaRequired,
  roles,
  isSelf,
}: {
  userId: string;
  roleId: string;
  status: string;
  mfaRequired: boolean;
  roles: Option[];
  isSelf: boolean;
}) {
  const t = useTranslations("admin");
  const tc = useTranslations("common");
  const { run, pending } = useAction();
  return (
    <div className="flex flex-wrap items-center gap-3">
      <Select
        className="w-48"
        value={roleId}
        disabled={pending || isSelf}
        onChange={(e) => void run(() => updatePlatformUser(userId, { role_id: e.target.value }))}
        options={roles}
        aria-label={t("platformRole")}
      />
      <label className="flex items-center gap-2 text-xs">
        {t("mfaRequired")}
        <Switch
          checked={mfaRequired}
          disabled={pending}
          onCheckedChange={(v) => void run(() => updatePlatformUser(userId, { mfa_required: v }))}
        />
      </label>
      {!isSelf ? (
        <Button
          size="xs"
          variant={status === "active" ? "danger-outline" : "outline"}
          loading={pending}
          onClick={() =>
            void run(() => updatePlatformUser(userId, { status: status === "active" ? "deactivated" : "active" }))
          }
        >
          {status === "active" ? tc("disable") : tc("enable")}
        </Button>
      ) : null}
    </div>
  );
}

export function RetryJobButton({ jobId }: { jobId: string }) {
  const t = useTranslations("admin");
  const { run, pending } = useAction();
  return (
    <Button size="xs" variant="outline" loading={pending} onClick={() => void run(() => retryJob(jobId))}>
      {t("retry")}
    </Button>
  );
}

export function FeatureFlagToggle({ flagKey, enabled }: { flagKey: string; enabled: boolean }) {
  const { run, pending } = useAction();
  return (
    <Switch
      checked={enabled}
      disabled={pending}
      onCheckedChange={(v) => void run(() => setFeatureFlag(flagKey, v))}
      aria-label={flagKey}
    />
  );
}

export function NewFeatureFlagForm() {
  const tc = useTranslations("common");
  const { run, pending } = useAction();
  return (
    <form
      className="flex flex-wrap gap-2 border-t border-border p-4"
      onSubmit={(e) => {
        e.preventDefault();
        const form = e.currentTarget;
        const f = new FormData(form);
        void run(() => createFeatureFlag(String(f.get("key")), String(f.get("description") ?? "")), {
          onSuccess: () => form.reset(),
        });
      }}
    >
      <Input name="key" required dir="ltr" placeholder="feature.key" className="w-48" aria-label="key" />
      <Input name="description" placeholder={tc("description")} className="flex-1" aria-label={tc("description")} />
      <Button type="submit" variant="outline" loading={pending}>
        <Plus />
        {tc("add")}
      </Button>
    </form>
  );
}

export function AnnouncementControls({ id, published }: { id: string; published: boolean }) {
  const tc = useTranslations("common");
  const { run, pending } = useAction();
  return (
    <span className="flex items-center gap-2">
      <Switch
        checked={published}
        disabled={pending}
        onCheckedChange={(v) => void run(() => setAnnouncementPublished(id, v))}
        aria-label="published"
      />
      <Button
        size="icon-sm"
        variant="ghost"
        aria-label={tc("delete")}
        onClick={() => window.confirm(tc("areYouSure")) && void run(() => deleteAnnouncement(id))}
      >
        <Trash2 />
      </Button>
    </span>
  );
}

export function PlatformInviteForm({ roles }: { roles: Option[] }) {
  const t = useTranslations("admin");
  const tc = useTranslations("common");
  const { run, pending } = useAction();
  const [result, setResult] = useState<{ link: string; emailed: boolean } | null>(null);
  return (
    <Card>
      <CardHeader title={t("inviteStaff")} />
      <CardBody className="space-y-3">
        <form
          className="grid gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            const form = e.currentTarget;
            const f = new FormData(form);
            void run(
              () =>
                invitePlatformUser({
                  email: f.get("email"),
                  full_name: f.get("full_name"),
                  platform_role_id: f.get("platform_role_id"),
                }),
              {
                onSuccess: (d) => {
                  setResult({ link: d.inviteLink, emailed: d.emailed });
                  form.reset();
                },
              },
            );
          }}
        >
          <FormField label={tc("email")} required>
            <Input name="email" type="email" required />
          </FormField>
          <FormField label={tc("name")}>
            <Input name="full_name" />
          </FormField>
          <FormField label={t("platformRole")} required>
            <Select name="platform_role_id" options={roles} required />
          </FormField>
          <Button type="submit" loading={pending}>
            {t("inviteStaff")}
          </Button>
        </form>
        {result ? <InviteLinkNotice link={result.link} emailed={result.emailed} /> : null}
      </CardBody>
    </Card>
  );
}

export function SupportAccessRequestForm({
  orgId,
  ticketId,
  modules,
}: {
  orgId: string;
  ticketId?: string;
  modules: Option[];
}) {
  const t = useTranslations("support");
  const tc = useTranslations("common");
  const { run, pending } = useAction();
  const [selected, setSelected] = useState<string[]>([]);
  return (
    <form
      className="grid gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        const form = e.currentTarget;
        const f = new FormData(form);
        void run(
          () =>
            requestCustomerAccess({
              organization_id: orgId,
              ticket_id: ticketId,
              reason: f.get("reason"),
              modules: selected,
              duration_hours: f.get("duration_hours"),
            }),
          {
            onSuccess: () => {
              form.reset();
              setSelected([]);
            },
          },
        );
      }}
    >
      <FormField label={tc("reason")} required>
        <Textarea name="reason" rows={3} minLength={10} required />
      </FormField>
      <FormField label={t("durationHours")}>
        <Input name="duration_hours" type="number" min="1" max="72" defaultValue="4" />
      </FormField>
      <fieldset className="flex flex-wrap gap-3">
        {modules.map((m) => (
          <Checkbox
            key={m.value}
            label={m.label}
            checked={selected.includes(m.value)}
            onCheckedChange={(c: boolean | "indeterminate") =>
              setSelected((s) => (c === true ? [...s, m.value] : s.filter((x) => x !== m.value)))
            }
          />
        ))}
      </fieldset>
      <Button type="submit" variant="outline" loading={pending} disabled={selected.length === 0}>
        {t("requestAccess")}
      </Button>
    </form>
  );
}

export function PlatformSettingEditor({ settingKey, value }: { settingKey: string; value: unknown }) {
  const tc = useTranslations("common");
  const { run, pending } = useAction();
  const [text, setText] = useState(JSON.stringify(value, null, 2));
  const [error, setError] = useState<string | null>(null);
  return (
    <form
      className="space-y-2"
      onSubmit={(e) => {
        e.preventDefault();
        try {
          const parsed = JSON.parse(text);
          setError(null);
          void run(() => savePlatformSetting(settingKey, parsed));
        } catch {
          setError("Invalid JSON");
        }
      }}
    >
      <Textarea
        rows={Math.min(12, text.split("\n").length + 1)}
        value={text}
        onChange={(e) => setText(e.target.value)}
        dir="ltr"
        className="font-mono text-xs"
        aria-label={settingKey}
      />
      {error ? <p className="text-xs text-danger">{error}</p> : null}
      <Button type="submit" size="sm" variant="outline" loading={pending}>
        {tc("save")}
      </Button>
    </form>
  );
}
