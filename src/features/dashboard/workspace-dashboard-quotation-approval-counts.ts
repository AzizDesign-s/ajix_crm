export const quotationApprovalKeys = ["approved", "rejected", "changes_requested"] as const;
export function dashboardQuotationApprovalCounts(raw: unknown) {
  if (!raw || typeof raw !== "object") return [];
  const data = raw as Record<string, unknown>;
  return quotationApprovalKeys.flatMap((key) => {
    const value = data[key];
    return typeof value === "number" && Number.isSafeInteger(value) && value >= 0 ? [{ key, value }] : [];
  });
}
