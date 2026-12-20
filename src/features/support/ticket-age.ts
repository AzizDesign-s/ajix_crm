export function ticketAge(createdAt: string, now: number): { value: number; unit: "minute" | "hour" | "day" } | null {
  const age = now - Date.parse(createdAt);
  if (!Number.isFinite(age) || age < 0) return null;
  const minutes = Math.floor(age / 60000);
  if (minutes < 60) return { value: minutes, unit: "minute" };
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return { value: hours, unit: "hour" };
  return { value: Math.floor(hours / 24), unit: "day" };
}

export function ticketAgeLabel(createdAt: string, now: number, locale: string) {
  const age = ticketAge(createdAt, now);
  return age
    ? new Intl.NumberFormat(locale, { style: "unit", unit: age.unit, unitDisplay: "short" }).format(age.value)
    : "–";
}
