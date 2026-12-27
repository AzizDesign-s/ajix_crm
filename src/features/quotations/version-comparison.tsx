import "server-only";
import { getTranslations } from "next-intl/server";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { createClient } from "@/lib/supabase/server";
import { formatCurrency, formatDate, formatNumber } from "@/lib/utils";
import {
  changedLineGroups,
  changedLinePositions,
  comparisonItemLimit,
  comparisonLineColumns,
} from "./version-comparison-model";

type Version = {
  id: string;
  version_no: number;
  status: string;
  issue_date: string;
  valid_until: string | null;
  total: number | string;
  tax_total: number | string;
  discount_total: number | string;
  subtotal: number | string;
  terms: string | null;
  customer_notes: string | null;
};

export async function QuotationVersionComparison({
  orgId,
  quoteId,
  currency,
  locale,
  prior,
  selected,
}: {
  orgId: string;
  quoteId: string;
  currency: string;
  locale: string;
  prior: Version;
  selected: Version;
}) {
  const supabase = await createClient();
  const t = await getTranslations("quotations");
  const c = await getTranslations("quotationComparison");
  const d = await getTranslations("quotationDocument");
  const items = (v: Version) =>
    supabase
      .from("quotation_items")
      .select(comparisonLineColumns, { count: "exact" })
      .eq("organization_id", orgId)
      .eq("version_id", v.id)
      .order("sort_order")
      .order("id")
      .limit(comparisonItemLimit);
  const response = (v: Version) =>
    supabase
      .from("quotation_responses")
      .select("event")
      .eq("organization_id", orgId)
      .eq("quotation_id", quoteId)
      .eq("version_id", v.id)
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .limit(1)
      .maybeSingle();
  const [a, b, ar, br] = await Promise.all([items(prior), items(selected), response(prior), response(selected)]);
  const complete =
    !a.error &&
    !b.error &&
    a.count !== null &&
    b.count !== null &&
    a.count === a.data?.length &&
    b.count === b.data?.length;
  const groups = complete ? changedLineGroups(a.data!, b.data!) : null;
  const positions = complete ? changedLinePositions(a.data!, b.data!) : null;
  const versionTitle = (v: Version) => t("version", { version: v.version_no });
  const status = (v: Version) =>
    v.status === "superseded"
      ? d("superseded")
      : v.status === "withdrawn"
        ? d("withdrawn")
        : t(`internal.${v.status}` as "internal.draft");
  const event = (r: typeof ar) =>
    r.error
      ? c("unavailable")
      : r.data?.event === "revision_requested"
        ? c("revisionRequested")
        : r.data?.event
          ? t(`customer.${r.data.event}` as "customer.sent")
          : c("noEvent");
  const money = (v: number | string) => formatCurrency(v, currency, locale);
  const count = (n: number | null) => (n === null ? c("unavailable") : formatNumber(n, locale));
  const rows = [
    [t("internalStatus"), status(prior), status(selected)],
    [c("lastEvent"), event(ar), event(br)],
    [t("issueDate"), formatDate(prior.issue_date, locale), formatDate(selected.issue_date, locale)],
    [t("validUntil"), formatDate(prior.valid_until, locale), formatDate(selected.valid_until, locale)],
    [t("subtotal"), money(prior.subtotal), money(selected.subtotal)],
    [t("discountTotal"), money(prior.discount_total), money(selected.discount_total)],
    [t("taxTotal"), money(prior.tax_total), money(selected.tax_total)],
    [t("grandTotal"), money(prior.total), money(selected.total)],
    [c("lineCount"), count(a.count), count(b.count)],
  ];
  return (
    <Card>
      <CardHeader title={c("title")} description={c("description", { currency })} />
      <CardBody className="space-y-3">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[340px] text-sm">
            <thead className="text-muted">
              <tr>
                <th scope="col" className="py-2 text-start">
                  {c("field")}
                </th>
                <th scope="col" className="px-2 py-2 text-end">
                  {versionTitle(prior)}
                </th>
                <th scope="col" className="px-2 py-2 text-end">
                  {versionTitle(selected)}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {rows.map(([label, before, after]) => (
                <tr key={label}>
                  <th scope="row" className="py-2 text-start font-medium">
                    {label}
                  </th>
                  <td className="tabular px-2 py-2 text-end">{before}</td>
                  <td className="tabular px-2 py-2 text-end">{after}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="text-sm text-muted">
          {c("termsNotes", {
            status:
              prior.terms !== selected.terms || prior.customer_notes !== selected.customer_notes
                ? c("changed")
                : c("unchanged"),
          })}
        </p>
        {groups === null ? (
          <p className="text-sm text-muted">
            {a.error || b.error ? c("unavailable") : c("tooMany", { limit: comparisonItemLimit })}
          </p>
        ) : (
          <p className="text-sm text-muted">
            {c("lineChanges", {
              fields: groups.length
                ? new Intl.ListFormat(locale).format(groups.map((group) => c(`groups.${group}`)))
                : c("none"),
            })}
          </p>
        )}
        {positions?.length ? (
          <details className="space-y-2 rounded-lg border border-border p-3">
            <summary className="cursor-pointer text-sm font-medium">
              {c("positionDetails", { count: positions.length })}
            </summary>
            <p className="text-xs text-muted">{c("positionNotice")}</p>
            <ul className="max-h-80 divide-y divide-border overflow-y-auto">
              {positions.map((line) => (
                <li key={line.position} className="flex flex-wrap justify-between gap-2 py-2 text-sm">
                  <span className="font-medium">
                    {c("position", { position: formatNumber(line.position, locale) })}
                  </span>
                  <span>
                    {line.kind === "changed"
                      ? new Intl.ListFormat(locale).format(line.groups.map((group) => c(`groups.${group}`)))
                      : c(line.kind)}
                  </span>
                </li>
              ))}
            </ul>
          </details>
        ) : null}
      </CardBody>
    </Card>
  );
}
