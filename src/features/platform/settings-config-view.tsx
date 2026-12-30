import { Badge } from "@/components/ui/badge";
import { buttonClass } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { EmptyState, ErrorState } from "@/components/ui/feedback";
import { Link } from "@/i18n/navigation";
import { canPlatform, type PlatformAccess } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { governanceCopy } from "./governance-copy";
import { billingDefaults, regionalConfig } from "./settings-config";
import { SettingsConfigForm } from "./settings-config-form";
import { settingsHubCopy } from "./settings-hub-copy";

export async function SettingsConfigView({
  locale,
  section,
  access,
}: {
  locale: string;
  section: "general" | "regional" | "business" | "security" | "advanced";
  access: PlatformAccess;
}) {
  const c = settingsHubCopy(locale);
  if (section === "security") {
    return (
      <div className="space-y-4">
        <Card>
          <CardHeader title={c.security} description={c.securityNote} />
          <CardBody className="space-y-3">
            <p className="text-sm text-muted">{c.accessInfo}</p>
            <p className="text-sm text-muted">{c.auditInfo}</p>
            <div className="flex flex-wrap gap-2">
              <Link href="/admin/settings?tab=profile" className={buttonClass("outline")}>
                {c.securityAccess}
              </Link>
              {canPlatform(access, "organizations.read") ? (
                <Link href="/admin/governance" className={buttonClass("outline")}>
                  {governanceCopy(locale).title}
                </Link>
              ) : null}
              {canPlatform(access, "audit.read") ? (
                <Link href="/admin/audit" className={buttonClass("outline")}>
                  {c.securityAudit}
                </Link>
              ) : null}
            </div>
          </CardBody>
        </Card>
      </div>
    );
  }
  const db = await createClient();
  const read = (key: string) => db.rpc("platform_settings_read", { p_key: key });
  const bad = (
    <ErrorState
      title={c.settingsLoadFailed}
      action={
        <a className={buttonClass("outline")} href={"/" + locale + "/admin/settings?tab=" + section}>
          {c.retry}
        </a>
      }
    />
  );
  if (section === "advanced") {
    const { data, error } = await read("feature_flags");
    if (error) return bad;
    const flags = Array.isArray(data) ? (data as { key: string; description: string; is_enabled: boolean }[]) : [];
    return (
      <>
        <Card>
          <CardHeader title={c.flags} description={c.flagsNote} />
          {!flags.length ? (
            <EmptyState title={c.noFlags} />
          ) : (
            <ul className="divide-y divide-border">
              {flags.map((flag) => (
                <li key={flag.key} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 text-sm">
                  <div>
                    <b>{flag.key}</b>
                    <p className="text-xs text-muted">{flag.description}</p>
                  </div>
                  <Badge>{flag.is_enabled ? c.configurationValue : c.configurationOff}</Badge>
                </li>
              ))}
            </ul>
          )}
        </Card>
        {canPlatform(access, "settings.manage") ? (
          <Link href="/admin/releases" className={buttonClass("outline", "sm", "me-2 mt-4")}>
            {locale === "ar" ? "إشعار الوصول المبكر" : "Early-access notice"}
          </Link>
        ) : null}
        {canPlatform(access, "integrations.read") ? (
          <Link href="/admin/integrations?tab=health" className={buttonClass("outline", "sm", "mt-4")}>
            {c.integration}
          </Link>
        ) : null}
      </>
    );
  }
  if (section === "general") {
    const [identity, legal] = await Promise.all([read("identity"), read("legal")]);
    if (identity.error || legal.error) return bad;
    const value = { ...(identity.data ?? {}), ...(legal.data ?? {}) } as Record<string, unknown>;
    const keys = ["name", "company", "website", "support_email", "trn", "terms_url", "privacy_url", "dpa_url"];
    return (
      <SettingsConfigForm
        section={section}
        initial={Object.fromEntries(keys.map((k) => [k, typeof value[k] === "string" ? value[k] : ""]))}
      />
    );
  }
  const key = section === "regional" ? "localization" : "billing_defaults";
  const { data, error } = await read(key);
  if (error) return bad;
  return (
    <SettingsConfigForm
      section={section}
      initial={
        section === "regional"
          ? { ...regionalConfig(data) }
          : { invoice_due_days: String(billingDefaults(data).invoice_due_days) }
      }
    />
  );
}
