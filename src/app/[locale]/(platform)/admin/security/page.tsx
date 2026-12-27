import { AccountSessions } from "@/features/profile/account-sessions";
import { SignInHistory } from "@/features/profile/sign-in-history";
import { Badge } from "@/components/ui/badge";
import { buttonClass } from "@/components/ui/button";
import { KeyRound, ListChecks, ShieldCheck, Info } from "lucide-react";
import { OptimusCommercialHeader, OptimusOverviewPanel } from "@/features/platform/optimus-commercial-ui";
import { securityCenterCopy, sessionSecurity } from "@/features/platform/security-center";
import { Link } from "@/i18n/navigation";
import { requirePlatform } from "@/lib/auth/platform";
import { getAccessSummary } from "@/lib/auth/session";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  return { title: securityCenterCopy((await params).locale).title };
}

export default async function PlatformSecurityCenter({ params }: { params: Promise<{ locale: string }> }) {
  await requirePlatform("audit.read");
  const { locale } = await params;
  const c = securityCenterCopy(locale);
  const summary = await getAccessSummary();
  const current = sessionSecurity(summary?.aal, summary?.platform?.mfa_required);
  return (
    <>
      <OptimusCommercialHeader list area="security" title={c.title} description={c.intro} />
      <div className="grid min-w-0 gap-4 lg:grid-cols-2">
        <OptimusOverviewPanel icon={ShieldCheck} title={c.assurance} description={c.assuranceDescription}>
          <Badge tone={current.assurance === "aal2" ? "green" : "slate"}>{c[current.assurance]}</Badge>
        </OptimusOverviewPanel>
        <OptimusOverviewPanel icon={KeyRound} title={c.requirement} description={c.requirementDescription}>
          <Badge>{c[current.requirement]}</Badge>
          <Link href="/admin/settings?tab=profile" className={buttonClass("outline", "sm")}>
            {c.profile}
          </Link>
        </OptimusOverviewPanel>
        <AccountSessions locale={locale} />
        <SignInHistory locale={locale} />
        <OptimusOverviewPanel icon={ListChecks} title={c.audit} description={c.auditNote}>
          <Link href="/admin/audit?scope=platform" className={buttonClass("outline", "sm")}>
            {c.audit}
          </Link>
        </OptimusOverviewPanel>
        <OptimusOverviewPanel icon={Info} title={c.limitations} description={c.limitationsNote} />
      </div>
    </>
  );
}
