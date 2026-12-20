const tokenPattern = /^[a-f0-9]{64}$/;

export function fragmentInviteToken(hash: string) {
  if (!hash.startsWith("#")) return null;
  const entries = [...new URLSearchParams(hash.slice(1))];
  const value = entries[0]?.[1] ?? "";
  return entries.length === 1 && entries[0]?.[0] === "invite" && tokenPattern.test(value) ? value : null;
}

export function fragmentInviteUrl(base: string, locale: string, token: string) {
  if (!tokenPattern.test(token)) return null;
  const url = new URL("/" + (locale === "ar" ? "ar" : "en") + "/accept-invite", base);
  url.hash = "invite=" + token;
  return url.toString();
}
