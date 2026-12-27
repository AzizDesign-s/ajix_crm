export type SummaryDeal = { status: string; value: number | string | null; currency: string | null };
export const SUMMARY_DEAL_LIMIT = 500;

/** Open and won deals linked to a record. Values add up only deals in the workspace currency. */
export function summarizeDeals(rows: readonly SummaryDeal[], currency: string) {
  const sum = (status: string) =>
    Math.round(
      rows
        .filter((row) => row.status === status && row.currency === currency)
        .reduce((total, row) => total + Number(row.value ?? 0), 0) * 100,
    ) / 100;
  return {
    complete: rows.length <= SUMMARY_DEAL_LIMIT,
    open: rows.filter((row) => row.status === "open").length,
    openValue: sum("open"),
    wonValue: sum("won"),
  };
}
