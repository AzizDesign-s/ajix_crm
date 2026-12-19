export const REPORT_MONTHS = [3, 6, 12, 24] as const;

export function reportMonths(value: string | null | undefined) {
  return REPORT_MONTHS.find((months) => String(months) === value) ?? 12;
}

export function reportMonthLabel(month: string, locale: string) {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) return month;
  return new Intl.DateTimeFormat(locale, { month: "short", year: "2-digit", timeZone: "UTC" }).format(
    new Date(month + "-01T00:00:00Z"),
  );
}
