import { zonedDayStart } from "@/lib/zoned-day";

export const createdDateRangeKeys = ["createdFrom", "createdThrough"] as const;
const keys = createdDateRangeKeys;
type DateParams = Pick<URLSearchParams, "getAll">;
const dayMs = 86400000;
const day = (value: string) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith("0000")) return null;
  const d = new Date(value + "T00:00:00.000Z");
  return Number.isFinite(+d) && d.toISOString().slice(0, 10) === value ? +d : null;
};
export function hasCreatedDateRange(params: DateParams) {
  return keys.some((key) => params.getAll(key).length > 0);
}
export function parseCreatedDateRange(params: DateParams, allowed: boolean, timezone = "UTC") {
  const f = params.getAll(keys[0]),
    t = params.getAll(keys[1]);
  if (!f.length && !t.length) return { ok: true, range: null } as const;
  if (!allowed || f.length !== 1 || t.length !== 1) return { ok: false } as const;
  const from = f[0]!,
    through = t[0]!,
    start = day(from),
    end = day(through);
  if (start === null || end === null || end < start || end - start > 365 * dayMs || through === "9999-12-31")
    return { ok: false } as const;
  return {
    ok: true,
    range: {
      from,
      through,
      start: new Date(zonedDayStart(from, timezone)).toISOString(),
      end: new Date(zonedDayStart(through, timezone, 1)).toISOString(),
    },
  } as const;
}
export function setCreatedDateRange(current: string, range?: { from: string; through: string }) {
  const params = new URLSearchParams(current);
  for (const key of keys) params.delete(key);
  if (range) {
    params.set(keys[0], range.from);
    params.set(keys[1], range.through);
  }
  params.set("page", "1");
  return params.toString();
}
