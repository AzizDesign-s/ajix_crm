import { ACTIVITY_TYPES } from "@/config/site";

export function calendarFilters(
  type: unknown,
  owner: unknown,
  audience: "mine" | "team",
  visibleOwners: readonly string[],
) {
  const kind =
    type === undefined || type === "" || type === "all"
      ? null
      : typeof type === "string" && ACTIVITY_TYPES.some((item) => item === type)
        ? type
        : undefined;
  const selected =
    audience === "mine" || owner === undefined || owner === "" || owner === "all"
      ? null
      : typeof owner === "string" && visibleOwners.includes(owner)
        ? owner
        : undefined;
  if (kind === undefined || selected === undefined) return null;
  return { type: kind, owner: selected };
}

export function activityCalendarHref(id: string) {
  return "/app/activities/" + id;
}
