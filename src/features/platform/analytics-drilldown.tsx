import type { ReactNode } from "react";
import { getTranslations } from "next-intl/server";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Link } from "@/i18n/navigation";
import { formatCurrency, formatNumber } from "@/lib/utils";
import { analyticsDrilldownCopy } from "./analytics-drilldown-copy";
import type { AnalyticsDrilldown } from "./analytics-drilldown-model";

function BreakdownTable({
  headings,
  rows,
  empty,
  label,
}: {
  headings: string[];
  rows: { id: string; label: ReactNode; values: string[] }[];
  empty: string;
  label: string;
}) {
  if (!rows.length) return <p className="text-sm text-muted">{empty}</p>;
  return (
    <div className="w-full min-w-0 overflow-x-auto focus-visible:outline" role="region" aria-label={label} tabIndex={0}>
      <table className="w-full text-sm">
        <thead>
          <tr>
            {headings.map((heading) => (
              <th scope="col" key={heading} className="px-2 py-2 text-start text-xs whitespace-nowrap">
                {heading}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {rows.map(({ id, label, values }) => (
            <tr key={id}>
              <th scope="row" className="px-2 py-2 text-start font-normal">
                {label}
              </th>
              {values.map((value, i) => (
                <td key={headings[i + 1]} className="px-2 py-2 whitespace-nowrap tabular-nums">
                  {value}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export async function AnalyticsDrilldownView({
  data,
  locale,
  currency,
  canSeeWorkspace,
}: {
  data: AnalyticsDrilldown | null;
  locale: string;
  currency: string;
  canSeeWorkspace: boolean;
}) {
  const c = analyticsDrilldownCopy(locale);
  const t = await getTranslations("admin");
  const tc = await getTranslations("common");
  const num = (n: number) => formatNumber(n, locale);
  if (!data)
    return (
      <Card className="mt-4">
        <CardBody>
          <p role="status" className="text-sm text-muted">
            {c.unavailable}
          </p>
        </CardBody>
      </Card>
    );

  return (
    <div className="mt-4 grid min-w-0 grid-cols-1 gap-4 xl:grid-cols-2">
      <Card className="min-w-0 xl:col-span-2">
        <CardHeader title={c.workspaces} description={c.workspacesHelp(currency)} />
        <CardBody>
          {!canSeeWorkspace || data.workspaces === null ? (
            <p className="text-sm text-muted">{c.workspaceRestricted}</p>
          ) : (
            <BreakdownTable
              label={c.workspaces}
              headings={[tc("name"), c.invoices, t("invoiced"), c.payments, t("collected")]}
              rows={data.workspaces.map((row) => ({
                id: row.id,
                label: (
                  <Link href={"/admin/organizations/" + row.id} className="text-primary hover:underline">
                    {row.name}
                  </Link>
                ),
                values: [
                  num(row.invoiceCount),
                  formatCurrency(row.invoiced, currency, locale),
                  num(row.paymentCount),
                  formatCurrency(row.collected, currency, locale),
                ],
              }))}
              empty={tc("noData")}
            />
          )}
        </CardBody>
      </Card>
      <Card className="min-w-0">
        <CardHeader title={c.packages} description={c.packagesHelp(currency)} />
        <CardBody>
          <BreakdownTable
            label={c.packages}
            headings={[tc("name"), c.active, c.trialing]}
            rows={data.packages.map((row) => ({
              id: row.id,
              label: row.name,
              values: [num(row.active), num(row.trialing)],
            }))}
            empty={tc("noData")}
          />
        </CardBody>
      </Card>
      <Card className="min-w-0">
        <CardHeader title={c.churn} description={c.churnHelp} />
        <CardBody>
          <dl className="divide-y divide-border text-sm">
            <div className="flex justify-between gap-2 py-2">
              <dt>{c.cancel}</dt>
              <dd>{num(data.churn.cancel)}</dd>
            </div>
            <div className="flex justify-between gap-2 py-2">
              <dt>{c.graceExpired}</dt>
              <dd>{num(data.churn.graceExpired)}</dd>
            </div>
          </dl>
        </CardBody>
      </Card>
    </div>
  );
}
