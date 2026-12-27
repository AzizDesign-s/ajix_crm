import { Megaphone } from "lucide-react";
import { buttonClass } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { EmptyState, ErrorState } from "@/components/ui/feedback";
import {
  attributionCopy,
  attributionSummary,
  attributionVisibleTotal,
} from "@/features/marketing/workspace-utm-attribution-model";
import { Link } from "@/i18n/navigation";
import { requirePermission } from "@/lib/auth/workspace";
import { createClient } from "@/lib/supabase/server";
import { formatNumber } from "@/lib/utils";
import { WorkspaceAdminHeader } from "../../workspace-admin-header";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  return { title: attributionCopy((await params).locale).title };
}
export default async function WorkspaceUtmAttribution({ params }: { params: Promise<{ locale: string }> }) {
  const ctx = await requirePermission("marketing.read");
  const { locale } = await params;
  const c = attributionCopy(locale);
  const result = await (await createClient()).rpc("workspace_utm_attribution_summary", { p_org: ctx.organization.id });
  const values = attributionSummary.safeParse(result.data);
  return (
    <>
      <WorkspaceAdminHeader
        title={c.title}
        description={c.description}
        icon={<Megaphone />}
        actions={
          <Link href="/app/marketing?tab=campaigns" className={buttonClass("outline", "sm")}>
            {c.back}
          </Link>
        }
      />
      {result.error || !values.success ? (
        <ErrorState title={c.unavailable} />
      ) : (
        <Card>
          <CardHeader
            title={
              <bdi>
                {values.data.from_day} – {values.data.to_day} UTC
              </bdi>
            }
            description={c.hint}
          />
          <CardBody>
            <p className="mb-3 text-xs text-muted">{c.singleSnapshot}</p>
            <p className="mb-3 text-sm font-medium">
              {values.data.truncated ? c.subtotal : c.total}:{" "}
              <bdi>{formatNumber(attributionVisibleTotal(values.data.rows), locale)}</bdi>
            </p>
            {!values.data.rows.length ? (
              <EmptyState title={c.empty} />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm" aria-label={c.title}>
                  <thead>
                    <tr className="border-b border-border">
                      <th scope="col" className="p-2 text-start">
                        {c.source}
                      </th>
                      <th scope="col" className="p-2 text-start">
                        {c.medium}
                      </th>
                      <th scope="col" className="p-2 text-end">
                        {c.leads}
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {values.data.rows.map((row) => (
                      <tr key={row.source + "/" + row.medium}>
                        <td className="p-2">{c.sources[row.source]}</td>
                        <td className="p-2">{c.media[row.medium]}</td>
                        <td className="p-2 text-end tabular-nums">{formatNumber(row.count, locale)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {values.data.truncated ? <p className="mt-3 text-xs text-muted">{c.incomplete}</p> : null}
          </CardBody>
        </Card>
      )}
    </>
  );
}
