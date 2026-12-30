"use client";

import { Plus, Trash2 } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useState, type ReactNode } from "react";
import { toast } from "sonner";
import {
  OptimusCreateFrame,
  OptimusCreateSection,
  OptimusCreateSummary,
  OptimusField,
  OptimusFieldsetHelp,
} from "@/components/platform/optimus-create-form";
import { OptimusWizardPanel } from "@/components/platform/optimus-wizard-panel";
import { organizationOptimusCopy } from "@/features/platform/organization-optimus-copy";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Checkbox, Switch } from "@/components/ui/controls";
import { Alert } from "@/components/ui/feedback";
import { Disclosure } from "@/components/ui/disclosure";
import { FormField } from "@/components/ui/form-field";
import { Input, Textarea } from "@/components/ui/input";
import { Modal } from "@/components/ui/overlay";
import { Select, type Option } from "@/components/ui/select";
import { useAction } from "@/hooks/use-action";
import { Link, useRouter } from "@/i18n/navigation";
import { provisioningJourney } from "./provisioning-journey-copy";
import type { ProvisioningDeliveryResult, ProvisioningDelivery } from "./provisioning-delivery";
import { requestCustomerAccess } from "@/features/support/actions";
import {
  createFeatureFlag,
  deleteAnnouncement,
  invitePlatformUser,
  provisionOrganization,
  purgeOrganization,
  resendOwnerInvite,
  savePlatformSetting,
  setAnnouncementPublished,
  setEntitlement,
  setFeatureFlag,
  setOrganizationStatus,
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
  regionalDefaults,
  pageTitle,
  pageDescription,
  breadcrumbs,
  pageActions,
  canReadPackages,
}: {
  canReadPackages: boolean;
  versions: VersionOption[];
  timezones: string[];
  currencies: string[];
  regionalDefaults?: { default_currency: string; default_timezone: string; default_locale: string };
  pageTitle: string;
  pageDescription?: string;
  breadcrumbs?: ReactNode;
  pageActions?: ReactNode;
}) {
  const t = useTranslations("admin.orgWizard");
  const locale = useLocale();
  const ui = organizationOptimusCopy(locale);
  const journey = provisioningJourney(locale);
  const tc = useTranslations("common");
  const router = useRouter();
  const { run, pending } = useAction();
  const [step, setStep] = useState(0);
  const [invite, setInvite] = useState<{ id: string; link: string; delivery: ProvisioningDeliveryResult } | null>(null);
  const [v, setV] = useState<Record<string, string | string[]>>({
    name: "",
    slug: "",
    industry: "",
    contact_name: "",
    contact_email: "",
    contact_phone: "",
    city: "",
    country: "AE",
    timezone: regionalDefaults?.default_timezone ?? "Asia/Dubai",
    currency: regionalDefaults?.default_currency ?? "AED",
    default_locale: regionalDefaults?.default_locale ?? "en",
    package_version_id: versions[0]?.id ?? "",
    mode: "trial",
    billing_cycle: versions[0]?.monthly === null && versions[0]?.annual != null ? "annual" : "monthly",
    price: "",
    extra_modules: [],
    owner_email: "",
    owner_name: "",
  });
  const set = (k: string, val: string | string[]) => setV((s) => ({ ...s, [k]: val }));
  const version = versions.find((x) => x.id === v.package_version_id);
  const steps = [
    { title: t("step1"), description: ui.section1 },
    { title: t("step2"), description: ui.section2 },
    { title: t("step3"), description: ui.section3 },
    { title: t("step4"), description: ui.section4 },
  ];
  const allowedCycle = v.billing_cycle === "annual" ? version?.annual != null : version?.monthly != null;
  const canNext = [
    String(v.name).trim().length >= 2 && /^[a-z0-9][a-z0-9-]{1,62}$/.test(String(v.slug)),
    Boolean(v.package_version_id) && allowedCycle,
    /^\S+@\S+\.\S+$/.test(String(v.owner_email)),
    true,
  ][step];

  const create = (delivery: ProvisioningDelivery) => {
    if (pending || !allowedCycle) return;
    void run(() => provisionOrganization({ ...v, price: v.price === "" ? undefined : v.price }, delivery), {
      refresh: false,
      onSuccess: (d) => setInvite({ id: d.id, link: d.inviteLink, delivery: d.delivery }),
    });
  };

  if (invite)
    return (
      <OptimusCreateFrame
        title={pageTitle}
        description={pageDescription}
        breadcrumbs={breadcrumbs}
        actions={pageActions}
      >
        <OptimusCreateSection title={t("provisioned")}>
          <Alert tone={invite.delivery === "failed" || invite.delivery === "not_configured" ? "warning" : "success"}>
            {journey[invite.delivery]}
          </Alert>
          <InviteLinkNotice link={invite.link} emailed={false} />
          <div className="flex flex-wrap gap-2">
            <Button
              variant="primary"
              onClick={() => router.push("/admin/organizations/" + invite.id + "?tab=onboarding")}
            >
              {journey.openOnboarding}
            </Button>
            <Button asChild variant="outline">
              <Link href={"/admin/organizations/" + invite.id + "?tab=onboarding#owner-invitations"}>
                {journey.retry}
              </Link>
            </Button>
          </div>
        </OptimusCreateSection>
      </OptimusCreateFrame>
    );

  const footer = (
    <div className="flex w-full flex-wrap items-center justify-between gap-3">
      <Button variant="outline" size="lg" disabled={step === 0} onClick={() => setStep((s) => s - 1)}>
        {tc("back")}
      </Button>
      {step < 3 ? (
        <Button size="md" disabled={!canNext} onClick={() => setStep((s) => s + 1)}>
          {tc("next")}
        </Button>
      ) : (
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="outline" disabled={pending || !allowedCycle} onClick={() => create("link")}>
            {journey.createLink}
          </Button>
          <Button loading={pending} disabled={!allowedCycle} onClick={() => create("email")}>
            {journey.createEmail}
          </Button>
        </div>
      )}
    </div>
  );

  return (
    <OptimusWizardPanel
      steps={steps}
      current={step}
      label={ui.progress}
      title={pageTitle}
      description={pageDescription}
      breadcrumbs={breadcrumbs}
      actions={pageActions}
      summary={
        <OptimusCreateSummary
          title={locale === "ar" ? "ملخص المؤسسة" : "Organization summary"}
          items={[
            { label: tc("name"), value: v.name },
            { label: t("package"), value: versions.find((version) => version.id === v.package_version_id)?.label },
            { label: tc("currency"), value: v.currency },
          ]}
        />
      }
      footer={footer}
    >
      {step === 0 ? (
        <>
          <OptimusCreateSection title={ui.workspaceSection}>
            <div className="grid gap-x-5 gap-y-4 sm:grid-cols-2">
              <OptimusField label={ui.workspaceName} help={ui.helpName} required>
                <Input
                  value={String(v.name)}
                  onChange={(e) => {
                    set("name", e.target.value);
                    if (!v.slug || String(v.slug) === slug(String(v.name))) set("slug", slug(e.target.value));
                  }}
                />
              </OptimusField>
              <OptimusField label={t("slug")} help={ui.helpSlug} required hint="a-z, 0-9, -">
                <Input dir="ltr" value={String(v.slug)} onChange={(e) => set("slug", e.target.value.toLowerCase())} />
              </OptimusField>
              <OptimusField label={t("industry")} help={ui.helpIndustry}>
                <Input value={String(v.industry)} onChange={(e) => set("industry", e.target.value)} />
              </OptimusField>
              <OptimusField label={tc("city")} help={ui.helpCity}>
                <Input value={String(v.city)} onChange={(e) => set("city", e.target.value)} />
              </OptimusField>
            </div>
          </OptimusCreateSection>
          <OptimusCreateSection title={ui.contactSection}>
            <div className="grid gap-x-5 gap-y-4 sm:grid-cols-2">
              <OptimusField label={ui.contactName} help={ui.helpContact}>
                <Input
                  value={String(v.contact_name)}
                  onChange={(e) => set("contact_name", e.target.value)}
                  placeholder={t("contactPerson")}
                />
              </OptimusField>
              <OptimusField label={tc("email")} help={ui.helpContactEmail}>
                <Input
                  type="email"
                  value={String(v.contact_email)}
                  onChange={(e) => set("contact_email", e.target.value)}
                />
              </OptimusField>
              <OptimusField label={tc("phone")} help={ui.helpPhone}>
                <Input
                  type="tel"
                  value={String(v.contact_phone)}
                  onChange={(e) => set("contact_phone", e.target.value)}
                />
              </OptimusField>
            </div>
          </OptimusCreateSection>
          <OptimusCreateSection title={ui.regionSection}>
            <div className="grid gap-x-5 gap-y-4 sm:grid-cols-2">
              <OptimusField label={t("timezone")} help={ui.helpTimezone}>
                <Select
                  value={String(v.timezone)}
                  onChange={(e) => set("timezone", e.target.value)}
                  options={timezones.map((z) => ({ value: z, label: z }))}
                />
              </OptimusField>
              <OptimusField label={tc("currency")} help={ui.helpCurrency}>
                <Select
                  value={String(v.currency)}
                  onChange={(e) => set("currency", e.target.value)}
                  options={currencies.map((c) => ({ value: c, label: c }))}
                />
              </OptimusField>
              <OptimusField label={t("language")} help={ui.helpLanguage}>
                <Select
                  value={String(v.default_locale)}
                  onChange={(e) => set("default_locale", e.target.value)}
                  options={[
                    { value: "en", label: "English" },
                    { value: "ar", label: "العربية" },
                  ]}
                />
              </OptimusField>
            </div>
          </OptimusCreateSection>
          <Disclosure label={journey.title}>
            <ol className="grid list-decimal gap-x-8 gap-y-2 ps-5 text-sm sm:grid-cols-2">
              {journey.stages.map((label) => (
                <li key={label}>{label}</li>
              ))}
            </ol>
            {canReadPackages ? (
              <Link
                href="/admin/packages"
                className="mt-3 inline-flex text-sm font-medium text-primary underline-offset-4 hover:underline"
              >
                {journey.packageLink}
              </Link>
            ) : null}
          </Disclosure>
        </>
      ) : null}
      {step === 1 ? (
        <OptimusCreateSection title={t("step2")} description={ui.section2}>
          <div className="grid gap-x-5 gap-y-4 sm:grid-cols-2">
            {versions.length === 0 ? (
              <Alert tone="warning" className="sm:col-span-2">
                {t("noVersions")}
              </Alert>
            ) : null}
            <OptimusField label={t("package")} help={ui.helpPackage} required className="sm:col-span-2">
              <Select
                value={String(v.package_version_id)}
                onChange={(e) => {
                  const selected = versions.find((item) => item.id === e.target.value);
                  set("package_version_id", e.target.value);
                  set("extra_modules", []);
                  if (v.billing_cycle === "annual" && selected?.annual == null && selected?.monthly != null)
                    set("billing_cycle", "monthly");
                  if (v.billing_cycle === "monthly" && selected?.monthly == null && selected?.annual != null)
                    set("billing_cycle", "annual");
                }}
                options={versions.map((x) => ({ value: x.id, label: x.label }))}
              />
            </OptimusField>
            <OptimusField label={t("mode")} help={ui.helpMode}>
              <Select
                value={String(v.mode)}
                onChange={(e) => set("mode", e.target.value)}
                options={[
                  { value: "trial", label: t("modeTrial") },
                  { value: "active", label: t("modeActive") },
                ]}
              />
            </OptimusField>
            <OptimusField label={t("billingCycle")} help={ui.helpCycle}>
              <Select
                value={String(v.billing_cycle)}
                onChange={(e) => set("billing_cycle", e.target.value)}
                options={[
                  ...(version?.monthly != null ? [{ value: "monthly", label: t("monthly") }] : []),
                  ...(version?.annual != null ? [{ value: "annual", label: t("annual") }] : []),
                ]}
              />
            </OptimusField>
            {!allowedCycle ? (
              <Alert tone="warning" className="sm:col-span-2">
                {ui.availableCycle}
              </Alert>
            ) : null}
            <OptimusField
              label={t("customPrice")}
              help={ui.helpPrice}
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
            </OptimusField>
            {version?.optional.length ? (
              <fieldset className="sm:col-span-2">
                <legend className="mb-2 inline-flex items-center gap-1 text-sm font-medium">
                  {t("optionalModules")}
                  <OptimusFieldsetHelp label={t("optionalModules")} help={ui.helpModules} />
                </legend>
                <div className="flex flex-wrap gap-4">
                  {version.optional.map((m) => (
                    <div key={m.key} className="flex items-center gap-1 rounded-md border border-border px-2 py-1">
                      <Checkbox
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
                      <OptimusFieldsetHelp label={m.name} help={ui.helpModuleChoice} />
                    </div>
                  ))}
                </div>
              </fieldset>
            ) : null}
          </div>
        </OptimusCreateSection>
      ) : null}
      {step === 2 ? (
        <OptimusCreateSection title={t("step3")} description={ui.section3}>
          <div className="grid gap-x-5 gap-y-4 sm:grid-cols-2">
            <OptimusField label={t("adminEmail")} help={ui.helpOwnerEmail} required>
              <Input type="email" value={String(v.owner_email)} onChange={(e) => set("owner_email", e.target.value)} />
            </OptimusField>
            <OptimusField label={t("adminName")} help={ui.helpOwnerName}>
              <Input value={String(v.owner_name)} onChange={(e) => set("owner_name", e.target.value)} />
            </OptimusField>
          </div>
        </OptimusCreateSection>
      ) : null}
      {step === 3 ? (
        <OptimusCreateSection title={t("step4")} description={ui.section4}>
          <Alert tone="info">{journey.options}</Alert>
          <dl className="grid gap-2 text-sm sm:grid-cols-2">
            {[
              [tc("name"), v.name],
              [t("slug"), v.slug],
              [t("package"), version?.label],
              [t("mode"), v.mode === "trial" ? t("modeTrial") : t("modeActive")],
              [t("billingCycle"), v.billing_cycle === "annual" ? t("annual") : t("monthly")],
              [t("timezone"), v.timezone],
              [tc("currency"), v.currency],
              [t("language"), v.default_locale === "ar" ? "العربية" : "English"],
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
        </OptimusCreateSection>
      ) : null}
    </OptimusWizardPanel>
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
  name,
  canDelete,
}: {
  orgId: string;
  status: string;
  slug: string;
  name: string;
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
        title={target ? t("orgStatusTitle", { action: options.find((o) => o.key === target)?.label ?? "", name }) : ""}
        description={target ? t(`orgStatusEffect.${target}` as "orgStatusEffect.active") : undefined}
        size="sm"
        footer={
          <>
            <Button variant="outline" onClick={() => setTarget(null)}>
              {tc("cancel")}
            </Button>
            <Button
              variant={target === "active" ? "primary" : "danger"}
              loading={pending}
              disabled={target !== "active" && reason.trim().length < 3}
              onClick={() =>
                void run(() => setOrganizationStatus(orgId, target!, reason), { onSuccess: () => setTarget(null) })
              }
            >
              {options.find((o) => o.key === target)?.label ?? tc("confirm")}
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
  const journey = provisioningJourney(useLocale());
  const { run, pending } = useAction();
  const [email, setEmail] = useState(defaultEmail);
  const [result, setResult] = useState<{ link: string; emailed: boolean } | null>(null);
  return (
    <div className="space-y-3">
      <p className="text-xs text-muted">{journey.replacementHelp}</p>
      <form
        className="flex flex-wrap items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          void run(() => resendOwnerInvite(orgId, email), {
            refresh: false,
            onSuccess: (d) => setResult({ link: d.inviteLink, emailed: d.emailed }),
          });
        }}
      >
        <OptimusField label={journey.ownerEmail} help={journey.replacementHelp} required className="min-w-48 flex-1">
          <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
        </OptimusField>
        <Button type="submit" variant="outline" loading={pending}>
          {journey.replacement}
        </Button>
      </form>
      {result ? <InviteLinkNotice link={result.link} emailed={result.emailed} /> : null}
    </div>
  );
}

/* ------------------------------- Packages --------------------------------- */

/* ------------------------------ Staff & ops ------------------------------- */

export function PlatformUserControls({
  userId,
  roleId,
  status,
  mfaRequired,
  canChangeMfa,
  roles,
  isSelf,
}: {
  userId: string;
  roleId: string;
  status: string;
  mfaRequired: boolean;
  canChangeMfa: boolean;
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
      {canChangeMfa ? (
        <label className="flex items-center gap-2 text-xs">
          {t("mfaRequired")}
          <Switch
            checked={mfaRequired}
            disabled={pending}
            onCheckedChange={(v) => void run(() => updatePlatformUser(userId, { mfa_required: v }))}
          />
        </label>
      ) : null}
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
        onClick={() =>
          window.confirm(`${tc("areYouSure")} ${tc("cannotUndo")}`) && void run(() => deleteAnnouncement(id))
        }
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
