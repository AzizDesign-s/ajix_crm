export const dealAgeThresholds = ["7", "30", "90"] as const;
const day = 86_400_000;

export function openDealAgeDays(status: unknown, createdAt: unknown, now: number) {
  if (status !== "open" || typeof createdAt !== "string" || !Number.isFinite(now)) return null;
  const created = Date.parse(createdAt);
  if (!Number.isFinite(created) || created > now) return null;
  return Math.floor((now - created) / day);
}

export function parseDealAgeFilter(params: Pick<URLSearchParams, "getAll">, allowed: boolean, now: number) {
  const values = params.getAll("ageMin");
  if (!values.length) return { ok: true, cutoff: null } as const;
  const threshold = dealAgeThresholds.find((value) => value === values[0]);
  if (!allowed || values.length !== 1 || !threshold || !Number.isFinite(now)) return { ok: false } as const;
  return { ok: true, cutoff: new Date(now - Number(threshold) * day).toISOString(), threshold } as const;
}
