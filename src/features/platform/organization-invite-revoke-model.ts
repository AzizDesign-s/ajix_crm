import { z } from "zod";
export const inviteTarget = z.object({ org: z.uuid(), invite: z.uuid() });
export const pendingInviteList = z
  .array(
    z.object({
      invite_id: z.uuid(),
      role_name: z.string(),
      recipient_hint: z.string().regex(/^.\*\*\*@.\*\*\*$/u),
      created_at: z.iso.datetime({ offset: true }),
      expires_at: z.iso.datetime({ offset: true }),
    }),
  )
  .max(20);
export const canManagePendingInvites = (aal: unknown) => aal === "aal2";
