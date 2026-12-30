import { PageHeader } from "@/components/ui/page-header";
import { OptimusCommercialScreen } from "@/features/platform/optimus-commercial-ui";
import { ArrowLeftRight, CopyCheck } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { EmptyState, ErrorState } from "@/components/ui/feedback";
import { DuplicateActions } from "@/features/leads/duplicate-actions";
import { Link } from "@/i18n/navigation";
import { requirePermission } from "@/lib/auth/workspace";
import { canWrite } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { formatRelative } from "@/lib/utils";

export async function generateMetadata() {
  const t = await getTranslations("duplicates");
  return { title: t("title") };
}

export default async function DuplicatesPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const ctx = await requirePermission("leads.read");
  const t = await getTranslations("duplicates");
  const archive = await getTranslations("contactArchive");
  const tn = await getTranslations("nav");
  const tc = await getTranslations("common");
  const supabase = await createClient();
  const { data: candidates, error } = await supabase.rpc("workspace_lead_duplicate_candidates", {
    p_org: ctx.organization.id,
  });

  const leadIds = [
    ...new Set(
      (candidates ?? [])
        .flatMap((c: { record_id: string; match_type: string; match_id: string }) => [
          c.record_id,
          c.match_type === "lead" ? c.match_id : null,
        ])
        .filter(Boolean),
    ),
  ] as string[];
  const contactIds = (candidates ?? [])
    .filter((c: { match_type: string }) => c.match_type === "contact")
    .map((c: { match_id: string }) => c.match_id);
  const [{ data: leads }, { data: contacts }] = await Promise.all([
    leadIds.length
      ? supabase.from("leads").select("id, full_name, email, phone, company_name, created_at").in("id", leadIds)
      : Promise.resolve({ data: [] as never[] }),
    contactIds.length
      ? supabase
          .from("contacts")
          .select("id, full_name, email, phone, archived_at")
          .eq("organization_id", ctx.organization.id)
          .is("deleted_at", null)
          .in("id", contactIds)
      : Promise.resolve({ data: [] as never[] }),
  ]);
  const leadMap = new Map(
    (leads ?? []).map((l: { id: string }) => [
      l.id,
      l as { id: string; full_name: string; email: string | null; phone: string | null; company_name?: string | null },
    ]),
  );
  const contactMap = new Map(
    (contacts ?? []).map((c: { id: string }) => [
      c.id,
      c as { id: string; full_name: string; email: string | null; phone: string | null; archived_at: string | null },
    ]),
  );
  const canUpdate = canWrite(ctx, "leads.update");

  const person = (
    p: { full_name: string; email: string | null; phone: string | null; archived_at?: string | null } | undefined,
    href: string,
    kind: string,
  ) =>
    p ? (
      <div className="min-w-0">
        <Link href={href} className="font-medium hover:text-primary hover:underline">
          {p.full_name}
        </Link>{" "}
        <Badge>{kind}</Badge>
        {p.archived_at ? <Badge>{archive("archived")}</Badge> : null}
        <p className="truncate text-xs text-muted rtl:text-right" dir="ltr">
          {[p.email, p.phone].filter(Boolean).join(" · ")}
        </p>
      </div>
    ) : (
      <span className="text-muted">—</span>
    );

  return (
    <OptimusCommercialScreen>
      <PageHeader
        title={t("title")}
        description={t("subtitle")}
        breadcrumbs={[{ label: tn("leads"), href: "/app/leads" }, { label: t("title") }]}
      />
      <Card>
        {error ? (
          <ErrorState title={t("reviewUnavailable")} />
        ) : (candidates ?? []).length === 0 ? (
          <EmptyState icon={<CopyCheck />} title={t("emptyTitle")} body={t("emptyBody")} />
        ) : (
          <ul className="divide-y divide-border">
            {(candidates ?? []).map(
              (c: {
                id: string;
                record_id: string;
                match_type: string;
                match_id: string;
                reasons: string[];
                score: number | null;
                created_at: string;
              }) => (
                <li key={c.id} className="space-y-3 px-4 py-4 sm:px-5">
                  <div className="flex flex-wrap items-center gap-2 text-13 text-muted">
                    {c.score !== null ? (
                      <Badge tone={c.score >= 90 ? "red" : "amber"}>
                        {t("score")} {c.score}%
                      </Badge>
                    ) : null}
                    {c.reasons.length ? (
                      <span>
                        {t("reasons")}: {c.reasons.map((r) => (r === "email" ? tc("email") : tc("phone"))).join(", ")}
                      </span>
                    ) : null}
                    <span className="ms-auto">{formatRelative(c.created_at, locale)}</span>
                  </div>
                  <div className="grid grid-cols-1 items-stretch gap-2 md:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] md:gap-3">
                    <div className="min-w-0 rounded-lg border border-border p-3">
                      <p className="mb-1 text-xs font-medium text-muted">{t("record")}</p>
                      {person(leadMap.get(c.record_id), `/app/leads/${c.record_id}`, tn("leads"))}
                    </div>
                    <ArrowLeftRight className="m-auto size-4 text-subtle max-md:rotate-90" aria-hidden />
                    <div className="min-w-0 rounded-lg border border-border p-3">
                      <p className="mb-1 text-xs font-medium text-muted">{t("match")}</p>
                      {c.match_type === "lead"
                        ? person(leadMap.get(c.match_id), `/app/leads/${c.match_id}`, tn("leads"))
                        : person(contactMap.get(c.match_id), `/app/contacts/${c.match_id}`, tn("contacts"))}
                    </div>
                  </div>
                  <DuplicateActions candidateId={c.id} canMerge={c.match_type === "lead"} disabled={!canUpdate} />
                </li>
              ),
            )}
          </ul>
        )}
      </Card>
    </OptimusCommercialScreen>
  );
}
