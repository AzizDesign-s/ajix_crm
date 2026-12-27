import { z } from "zod";

export const MAX_AUTHENTICATORS = 5;
export const authenticatorNameInput = z.string().trim().min(2).max(40);
export type Authenticator = { id: string; name: string | null; createdAt: string };

type Factor = { id: string; friendly_name?: string | null; created_at: string; status: string };

/** Names made by the sign-in page are only there to be unique, so they are not shown. */
export function authenticators(factors: readonly Factor[] | null | undefined): Authenticator[] {
  return (factors ?? [])
    .filter(({ status }) => status === "verified")
    .map(({ id, friendly_name, created_at }) => ({
      id,
      name: friendly_name && !/^AJIX CRM [0-9a-f-]{36}$/.test(friendly_name) ? friendly_name : null,
      createdAt: created_at,
    }))
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

export const twoFactorHelpResult = z.object({ status: z.enum(["sent", "already", "support", "not_needed"]) });
