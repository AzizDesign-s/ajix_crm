/**
 * True when a browser request came from this site's own pages. The server's own idea of its address
 * (`request.url`) can differ from the address people open, so the Host header and the configured
 * public address are accepted too. A page on another site cannot choose either of them.
 */
export function isSameOrigin(request: Request, appUrl?: string) {
  const origin = request.headers.get("origin");
  if (!origin || !URL.canParse(origin)) return false;
  const from = new URL(origin);
  if (from.origin !== origin || !/^https?:$/.test(from.protocol)) return false;
  if (origin === new URL(request.url).origin) return true;
  if (appUrl && URL.canParse(appUrl) && origin === new URL(appUrl).origin) return true;
  return from.host === request.headers.get("host");
}
