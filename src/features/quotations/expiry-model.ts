/** The quoted date is inclusive in the workspace's local calendar. */
export function offerManualQuotationExpiry(validUntil: string | null, timezone: string, now = new Date()) {
  if (!validUntil || !/^\d{4}-\d{2}-\d{2}$/.test(validUntil)) return false;
  const parts = (zone: string) =>
    new Intl.DateTimeFormat("en-CA", {
      timeZone: zone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).formatToParts(now);
  let local: Intl.DateTimeFormatPart[];
  try {
    local = parts(timezone);
  } catch {
    local = parts("UTC");
  }
  const field = (kind: string) => local.find((x) => x.type === kind)?.value;
  return validUntil < `${field("year")}-${field("month")}-${field("day")}`;
}
