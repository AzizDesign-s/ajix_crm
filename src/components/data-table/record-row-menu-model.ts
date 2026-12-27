const entities = ["leads", "contacts", "companies", "deals", "products"] as const;
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/u;

export function recordRowDetailPath(rowId: string, href: string, locale: string): string | null {
  if (!uuid.test(rowId) || (locale !== "en" && locale !== "ar")) return null;
  const expected = entities.map((entity) => "/app/" + entity + "/" + rowId);
  return expected.includes(href) ? "/" + locale + href : null;
}

export function absoluteRecordRowLink(origin: string, path: string): string | null {
  try {
    const src = new URL(origin);
    if (src.origin !== origin || !["http:", "https:"].includes(src.protocol)) return null;
    const [empty, locale, app, entity, id, ...rest] = path.split("/");
    if (empty !== "" || app !== "app" || !entity || !id || rest.length) return null;
    if (recordRowDetailPath(id, "/" + app + "/" + entity + "/" + id, locale ?? "") !== path) return null;
    return new URL(path, src).toString();
  } catch {
    return null;
  }
}

export async function copyRecordRowId(rowId: string, write?: (value: string) => Promise<void>) {
  if (!uuid.test(rowId) || !write) return false;
  try {
    await write(rowId);
    return true;
  } catch {
    return false;
  }
}

export async function copyRecordRowLink(origin: string, path: string, write?: (value: string) => Promise<void>) {
  const link = absoluteRecordRowLink(origin, path);
  if (!link || !write) return false;
  try {
    await write(link);
    return true;
  } catch {
    return false;
  }
}
