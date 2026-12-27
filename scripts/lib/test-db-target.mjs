/** The test reset command can only target specifically named local disposable databases. */
export function validateDisposableDatabaseTarget(base, name) {
  let url;
  try {
    url = new URL(base);
  } catch {
    return null;
  }
  if (
    !["postgres:", "postgresql:"].includes(url.protocol) ||
    !["localhost", "127.0.0.1"].includes(url.hostname) ||
    !/^\/?$/.test(url.pathname) ||
    url.search ||
    url.hash ||
    !/^(ajix_test|ajix_[a-z0-9_]+_qa|test_org_[a-z0-9_]+_qa|ajix_disposable|ajix_test_org_integrated)$/.test(name)
  )
    return null;
  return base.replace(/\/$/, "");
}
