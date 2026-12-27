export const minRecordWidth = 112;
export const maxRecordWidth = 480;
export const defaultRecordWidth = 160;
export function clampRecordWidth(width: number) {
  return Math.min(maxRecordWidth, Math.max(minRecordWidth, Math.round(width)));
}
export function decodeRecordWidths(raw: string, allowed: ReadonlySet<string>) {
  const widths = new Map<string, number>();
  if (!raw || raw.length > 8192) return widths;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) return widths;
    for (const [key, value] of Object.entries(parsed)) {
      if (allowed.has(key) && typeof value === "number" && Number.isFinite(value)) {
        widths.set(key, clampRecordWidth(value));
      }
    }
  } catch {
    /* Ignore invalid browser preferences. */
  }
  return widths;
}
export function recordResizeKey(key: string, current: number, rtl: boolean, coarse: boolean) {
  if (key === "Home") return minRecordWidth;
  if (key === "End") return maxRecordWidth;
  if (key === "ArrowRight" || key === "ArrowLeft") {
    return clampRecordWidth(current + (coarse ? 32 : 8) * (key === "ArrowRight" ? 1 : -1) * (rtl ? -1 : 1));
  }
}

export function recordWidthStorageKey(scope: string | undefined) {
  return scope ? "ajix-record-widths-v1:" + scope : "";
}

export function clearStoredRecordWidths(storage: Pick<Storage, "removeItem">, scope: string | undefined) {
  const key = recordWidthStorageKey(scope);
  if (!key) return false;
  storage.removeItem(key);
  return true;
}

/** The width that shows the widest measured content, kept inside the narrowest and widest allowed. */
export function fittedRecordWidth(contents: readonly number[], spacing = 0) {
  const widest = Math.max(0, ...contents.filter((width) => Number.isFinite(width)));
  return clampRecordWidth(Math.ceil(widest) + spacing);
}
