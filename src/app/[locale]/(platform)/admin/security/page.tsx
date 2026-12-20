import { Badge } from "@/components/ui/badge";
import { buttonClass } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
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
      <PageHeader title={c.title} description={c.intro} />
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader title={c.assurance} description={c.assuranceDescription} />
          <CardBody>
            <Badge tone={current.assurance === "aal2" ? "green" : "slate"}>{c[current.assurance]}</Badge>
          </CardBody>
        </Card>
        <Card>
          <CardHeader title={c.requirement} description={c.requirementDescription} />
          <CardBody className="flex flex-wrap items-center gap-3">
            <Badge>{c[current.requirement]}</Badge>
            <Link href="/admin/settings?tab=profile" className={buttonClass("outline", "sm")}>
              {c.profile}
            </Link>
          </CardBody>
        </Card>
        <Card>
          <CardHeader title={c.audit} description={c.auditNote} />
          <CardBody>
            <Link href="/admin/audit?scope=platform" className={buttonClass("outline", "sm")}>
              {c.audit}
            </Link>
          </CardBody>
        </Card>
        <Card>
          <CardHeader title={c.limitations} />
          <CardBody>
            <p className="text-sm text-muted">{c.limitationsNote}</p>
          </CardBody>
        </Card>
      </div>
    </>
  );
}
