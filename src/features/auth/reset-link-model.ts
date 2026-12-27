export type ResetLinkTokens = { access_token: string; refresh_token: string };

/** Reads a recovery link's fragment. Any other link type, or an error from the provider, is refused. */
export function resetLinkTokens(hash: string): ResetLinkTokens | null {
  const values = new URLSearchParams(hash.replace(/^#/, ""));
  const access_token = values.get("access_token");
  const refresh_token = values.get("refresh_token");
  if (values.get("type") !== "recovery" || values.has("error") || !access_token || !refresh_token) return null;
  return { access_token, refresh_token };
}
