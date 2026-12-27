import { z } from "zod";
export const integrationDirectory = z.object({
  forms: z.object({ total: z.number(), active: z.number(), submissions: z.number() }),
  meta: z.array(
    z.object({
      id: z.uuid(),
      name: z.string().nullable(),
      active: z.boolean(),
      added_at: z.string(),
      expires_on: z.iso.date().nullable(),
    }),
  ),
  meta_status: z.object({ last_event_at: z.string().nullable(), has_error: z.boolean() }),
});

/** State of a recorded credential date. `today` is the workspace's calendar day. */
export function credentialState(expiresOn: string | null, today: string) {
  if (!expiresOn) return "unknown" as const;
  if (expiresOn <= today) return "expired" as const;
  const days = (Date.parse(expiresOn) - Date.parse(today)) / 86_400_000;
  return days <= 14 ? ("soon" as const) : ("valid" as const);
}
