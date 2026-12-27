/** Next's local server may canonicalize a loopback request URL to localhost.
 * Accept only the configured loopback origin with the exact matching Host and port.
 * Hosted origins retain the original strict Origin-vs-URL comparison.
 */
export function workspaceExportSameOrigin(request: Request, configuredAppUrl: string) {
  const origin = request.headers.get("origin");
  const actual = new URL(request.url);
  if (origin === actual.origin) return true;
  const configured = new URL(configuredAppUrl);
  const loopback = (host: string) => host === "localhost" || host === "127.0.0.1" || host === "[::1]";
  return (
    loopback(actual.hostname) &&
    loopback(configured.hostname) &&
    actual.protocol === configured.protocol &&
    actual.port === configured.port &&
    request.headers.get("host") === configured.host &&
    origin === configured.origin
  );
}
