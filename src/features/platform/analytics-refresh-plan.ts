import { z } from "zod";

const definition = z.object({
  frequency: z.enum(["daily", "weekly"]),
  enabled: z.boolean(),
});

export function previewAnalyticsRefresh(input: unknown, now = new Date()) {
  const parsed = definition.safeParse(input);
  if (!parsed.success || !Number.isFinite(now.getTime())) return null;
  const { frequency, enabled } = parsed.data;
  if (!enabled) return { enabled: false, frequency } as const;
  const next = new Date(now);
  next.setUTCHours(0, 0, 0, 0);
  if (frequency === "daily") next.setUTCDate(next.getUTCDate() + 1);
  else next.setUTCDate(next.getUTCDate() + ((8 - next.getUTCDay()) % 7 || 7));
  const through = new Date(next);
  through.setUTCDate(through.getUTCDate() - 1);
  const from = new Date(through);
  if (frequency === "weekly") from.setUTCDate(from.getUTCDate() - 6);
  return {
    enabled: true,
    frequency,
    next: next.toISOString(),
    from: from.toISOString().slice(0, 10),
    through: through.toISOString().slice(0, 10),
  } as const;
}
