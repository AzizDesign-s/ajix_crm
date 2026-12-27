export function webFormOrigins(raw: string | null | undefined) {
  const entries = (raw ?? "").split(/[\s,]+/).filter(Boolean);
  if (entries.length > 20) return null;
  const normalized: string[] = [];
  for (const value of entries) {
    try {
      const u = new URL(value);
      if (
        !["http:", "https:"].includes(u.protocol) ||
        u.username ||
        u.password ||
        u.pathname !== "/" ||
        u.search ||
        u.hash
      )
        return null;
      if (!normalized.includes(u.origin)) normalized.push(u.origin);
    } catch {
      return null;
    }
  }
  return normalized;
}
