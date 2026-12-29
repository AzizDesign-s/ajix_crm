import { PageHeader } from "@/components/ui/page-header";
import { AccountSessions } from "@/features/profile/account-sessions";
import { SignInHistory } from "@/features/profile/sign-in-history";
import { buttonClass } from "@/components/ui/button";
import { Info, ListChecks, ShieldAlert, ShieldCheck } from "lucide-react";
import { OptimusOverviewPanel } from "@/features/platform/optimus-commercial-ui";
import { securityCenterCopy, sessionSecurity } from "@/features/platform/security-center";
import { Link } from "@/i18n/navigation";
import { requirePlatform } from "@/lib/auth/platform";
import { cn } from "@/lib/utils";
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
  const strong = current.assurance === "aal2";
  return (
    <div className="space-y-8">
      <PageHeader title={c.title} description={c.intro} />
      <section className="flex flex-wrap items-center gap-4 rounded-xl border border-border bg-surface p-5 shadow-xs">
        <span
          aria-hidden
          className={cn(
            "grid size-12 shrink-0 place-items-center rounded-full [&_svg]:size-6",
            strong ? "bg-success-soft text-success" : "bg-warning-soft text-warning",
          )}
        >
          {strong ? <ShieldCheck /> : <ShieldAlert />}
        </span>
        <div className="min-w-0 flex-1 basis-64">
          <h2 className="text-13 text-muted">{c.assurance}</h2>
          <p className="text-lg leading-7 font-semibold">{c[current.assurance]}</p>
          <p className="text-13 text-muted">{c.assuranceDescription}</p>
        </div>
        <div className="min-w-0 flex-1 basis-64">
          <h2 className="text-13 text-muted">{c.requirement}</h2>
          <p className="text-lg leading-7 font-semibold">{c[current.requirement]}</p>
          <p className="text-13 text-muted">{c.requirementDescription}</p>
        </div>
        <Link href="/admin/settings?tab=profile" className={buttonClass(strong ? "outline" : "primary")}>
          {c.profile}
        </Link>
      </section>
      <div className="grid min-w-0 items-start gap-5 lg:grid-cols-2">
        <AccountSessions locale={locale} />
        <SignInHistory locale={locale} />
      </div>
      <div className="grid min-w-0 gap-5 lg:grid-cols-2">
        <OptimusOverviewPanel icon={ListChecks} title={c.audit} description={c.auditNote}>
          <Link href="/admin/audit?scope=platform" className={buttonClass("outline", "sm")}>
            {c.audit}
          </Link>
        </OptimusOverviewPanel>
        <OptimusOverviewPanel icon={Info} title={c.limitations} description={c.limitationsNote} />
      </div>
    </div>
  );
}
