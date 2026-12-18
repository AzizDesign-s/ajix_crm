"use client";

import { createBrowserClient } from "@supabase/ssr";

let client: ReturnType<typeof createBrowserClient> | null = null;

/** Browser client (publishable key only). Used for MFA enrolment and direct uploads to signed URLs. */
export function getBrowserClient(url: string, key: string) {
  client ??= createBrowserClient(url, key);
  return client;
}
