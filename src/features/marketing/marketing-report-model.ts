import { z } from "zod";
import { can, fieldAccess, type WorkspaceContext } from "@/lib/permissions";

export const marketingDimensions = ["source", "campaign", "channel", "utm", "month"] as const;
export type MarketingDimension = (typeof marketingDimensions)[number];
const fields: Record<MarketingDimension, readonly string[]> = {
  source: ["source_id", "source", "source_key", "source_name"],
  campaign: ["campaign_id"],
  channel: ["campaign_id"],
  utm: ["utm", "utm_source"],
  month: [],
};
export function availableMarketingDimensions(ctx: WorkspaceContext) {
  if (!can(ctx, "marketing.read") || !can(ctx, "leads.read")) return [];
  return marketingDimensions.filter((dimension) =>
    ["created_at", ...fields[dimension]].every((field) => fieldAccess(ctx, "lead", field) !== "hidden"),
  );
}

const count = z.number().int().nonnegative();
export const marketingReport = z.object({
  currency: z.string().regex(/^[A-Z]{3}$/),
  groups: count,
  other_currency: count,
  rows: z
    .array(
      z.object({
        label: z.string().nullable(),
        leads: count,
        qualified: count.nullable(),
        converted: count.nullable(),
        won: count.nullable(),
        won_value: z
          .string()
          .regex(/^\d+(\.\d+)?$/)
          .nullable(),
      }),
    )
    .max(100),
});
export type MarketingReport = z.infer<typeof marketingReport>;

const day = 86_400_000;
const isoDay = z.iso.date();
/** Whole workspace days, 1 to 366 of them; the last 90 days when nothing was chosen. */
export function marketingPeriod(from: unknown, to: unknown, today: string) {
  if (from === undefined && to === undefined)
    return { from: new Date(Date.parse(today) - 89 * day).toISOString().slice(0, 10), to: today };
  const [start, end] = [isoDay.safeParse(from), isoDay.safeParse(to)];
  if (!start.success || !end.success) return null;
  const days = (Date.parse(end.data) - Date.parse(start.data)) / day;
  return days >= 0 && days <= 365 ? { from: start.data, to: end.data } : null;
}

/** Only the measures this person may see. */
export function marketingColumns(rows: MarketingReport["rows"]) {
  return (["leads", "qualified", "converted", "won", "won_value"] as const).filter((key) =>
    rows.some((row) => row[key] !== null),
  );
}
export const marketingRate = (part: number | null, leads: number) => (part === null || !leads ? null : part / leads);
