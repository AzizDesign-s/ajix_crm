export const announcementKinds = ["general", "maintenance", "subscription", "feature"] as const;
export const announcementStates = ["draft", "scheduled", "live", "ended"] as const;
type State = (typeof announcementStates)[number];
type Dates = { is_published: boolean; starts_at: string; ends_at: string | null };
export function announcementStatus(a: Dates, now = Date.now()): State {
  if (!a.is_published) return "draft";
  if (a.ends_at && Date.parse(a.ends_at) <= now) return "ended";
  return Date.parse(a.starts_at) > now ? "scheduled" : "live";
}

export function announcementPublicationTiming(a: Omit<Dates, "is_published">, now = Date.now()) {
  const planned = announcementStatus({ ...a, is_published: true }, now);
  return planned === "scheduled" ? "later" : planned === "live" ? "now" : null;
}
