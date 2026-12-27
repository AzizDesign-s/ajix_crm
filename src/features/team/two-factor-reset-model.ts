import { z } from "zod";

export const identityChecks = ["in_person", "video_call", "known_phone"] as const;
export const twoFactorResetInput = z.object({ member: z.uuid(), identity: z.enum(identityChecks) });
