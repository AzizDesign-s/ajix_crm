import { Badge, StatusBadge } from "@/components/ui/badge";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Link } from "@/i18n/navigation";
import { organizationOnboardingCopy } from "./organization-onboarding-copy";
import {
  inviteReadiness,
  onboardingHandover,
  type OrganizationOnboardingSnapshot,
  subscriptionReadiness,
} from "./organization-onboarding-model";

export function OrganizationOnboarding({
  locale,
  base,
  status,
  statusLabel,
  subscription,
  snapshot,
  canReadModules,
}: {
  locale: string;
  base: string;
  status: string;
  statusLabel: string;
  subscription:
    | { status: string; statusLabel: string; trial_ends_at: string | null; packageLabel: string | null }
    | null
    | undefined;
  snapshot?: OrganizationOnboardingSnapshot;
  canReadModules: boolean;
}) {
  const c = organizationOnboardingCopy(locale);
  const handover = onboardingHandover(status, subscription, snapshot);
  const format = new Intl.NumberFormat(locale);
  const modules = snapshot?.modules;
  const invites = snapshot?.invites ?? null;
  const ownerCount = snapshot?.activeOwners;
  const subscriptionState = subscriptionReadiness(subscription ?? undefined);
  const inviteState = inviteReadiness(invites);
  const inviteSummary = {
    unavailable: c.unavailable,
    pending: c.invitePending,
    accepted: c.inviteAccepted,
    inactive: c.inviteInactive,
    empty: c.inviteEmpty,
  }[inviteState];

  const rows: {
    label: string;
    value: React.ReactNode;
    detail?: string;
    link?: { href: string; label: string };
  }[] = [
    { label: c.workspace, value: <StatusBadge status={status} label={statusLabel} /> },
    {
      label: c.subscription,
      value: subscription ? (
        <StatusBadge
          status={subscription.status}
          label={subscriptionState === "trialEnded" ? c.trialEnded : subscription.statusLabel}
          tone={subscriptionState === "trialEnded" ? "amber" : undefined}
        />
      ) : (
        <Badge>{subscription === null ? c.noSubscription : c.unavailable}</Badge>
      ),
      detail: subscription ? (subscription.packageLabel ?? c.packageUnavailable) : undefined,
      link: subscription !== undefined ? { href: base + "?tab=subscription", label: c.reviewSubscription } : undefined,
    },
    {
      label: c.modules,
      value: (
        <Badge tone={modules?.additional ? "green" : "slate"}>
          {!modules
            ? c.unavailable
            : modules.system + modules.additional === 0
              ? c.noModules
              : c.moduleCounts(format.format(modules.system), format.format(modules.additional))}
        </Badge>
      ),
      link: canReadModules ? { href: base + "?tab=modules", label: c.reviewModules } : undefined,
    },
    {
      label: c.invitations,
      value: (
        <Badge tone={inviteState === "pending" ? "amber" : inviteState === "accepted" ? "blue" : "slate"}>
          {inviteSummary}
        </Badge>
      ),
      detail:
        invites && inviteState !== "empty"
          ? c.inviteCounts(
              format.format(invites.pending),
              format.format(invites.accepted),
              format.format(invites.expired),
              format.format(invites.revoked),
            )
          : undefined,
    },
    {
      label: c.owner,
      value: (
        <Badge tone={ownerCount ? "green" : "slate"}>
          {ownerCount == null
            ? c.unavailable
            : ownerCount === 0
              ? c.ownerEmpty
              : c.ownerCount(format.format(ownerCount))}
        </Badge>
      ),
    },
  ];

  return (
    <Card>
      <CardHeader title={c.title} description={c.description} />
      <CardBody className="space-y-5">
        <section className="space-y-3 rounded-lg border border-border bg-background p-4 sm:p-5" aria-label={c.handover}>
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-sm font-semibold">{c.handover}</h3>
            <Badge
              tone={
                handover.state === "handoverReady" ? "green" : handover.state === "handoverUnknown" ? "slate" : "amber"
              }
            >
              {c[handover.state]}
            </Badge>
          </div>
          {handover.tasks.length ? (
            <ul className="list-disc space-y-2 ps-5 text-sm">
              {handover.tasks.map((task) => (
                <li key={task}>{c[task]}</li>
              ))}
            </ul>
          ) : null}
          <p className="text-xs text-muted">{c.handoverNote}</p>
        </section>
        <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {rows.map(({ label, value, detail, link }) => (
            <div key={label} className="min-w-0 space-y-2 rounded-lg border border-border p-4">
              <dt className="text-sm font-medium text-muted">{label}</dt>
              <dd className="min-w-0 text-sm">
                {value}
                {detail ? <p className="mt-1 break-words text-muted">{detail}</p> : null}
              </dd>
              {link ? (
                <dd>
                  <Link href={link.href} className="text-sm font-medium text-primary hover:underline">
                    {link.label}
                  </Link>
                </dd>
              ) : null}
            </div>
          ))}
        </dl>
      </CardBody>
    </Card>
  );
}
