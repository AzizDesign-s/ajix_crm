import { z } from "zod";

const invitationHistoryRow = z.object({
  id: z.uuid(),
  email: z.string().min(1),
  status: z.enum(["pending", "accepted", "revoked", "expired"]),
  expires_at: z.iso.datetime({ offset: true }),
  created_at: z.iso.datetime({ offset: true }),
  role_id: z.uuid(),
});

/** Display expired pending records as expired without changing their persisted lifecycle. */
export function invitationHistory(rows: unknown, now: Date) {
  const parsed = z.array(invitationHistoryRow).max(25).safeParse(rows);
  if (!parsed.success || !Number.isFinite(now.getTime())) return null;
  return parsed.data.map((row) => ({
    ...row,
    displayStatus:
      row.status === "pending" && Date.parse(row.expires_at) <= now.getTime() ? ("expired" as const) : row.status,
  }));
}
