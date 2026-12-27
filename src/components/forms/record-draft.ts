/** Unfinished new-record forms, kept only in this browser tab (sessionStorage) and never sent anywhere. */
const PREFIX = "ajix-draft:";
const MAX_CHARS = 100_000;
const MAX_AGE_MS = 24 * 3_600_000;

export const draftStorageKey = (key: string) => PREFIX + key;

const read = (values: Record<string, unknown>, name: string) =>
  name.split(".").reduce<unknown>((node, part) => (node as Record<string, unknown> | undefined)?.[part], values);

export function encodeDraft(values: Record<string, unknown>, names: readonly string[], now: number) {
  const fields = Object.fromEntries(
    names.flatMap((name) => {
      const value = read(values, name);
      return value === undefined || value === null || value === "" ? [] : [[name, value]];
    }),
  );
  if (!Object.keys(fields).length) return null;
  const raw = JSON.stringify({ at: now, fields });
  return raw.length > MAX_CHARS ? null : raw;
}

/** Returns only fields the form still has, or null for a missing, damaged or day-old draft. */
export function decodeDraft(raw: string | null, names: readonly string[], now: number) {
  if (!raw || raw.length > MAX_CHARS) return null;
  try {
    const draft = JSON.parse(raw) as { at?: unknown; fields?: unknown };
    if (typeof draft.at !== "number" || now - draft.at > MAX_AGE_MS || draft.at > now + 60_000) return null;
    if (!draft.fields || typeof draft.fields !== "object" || Array.isArray(draft.fields)) return null;
    const known = new Set(names);
    const fields = Object.entries(draft.fields).filter(([name]) => known.has(name));
    return fields.length ? fields : null;
  } catch {
    return null;
  }
}

export function readDraft(key: string) {
  try {
    return sessionStorage.getItem(draftStorageKey(key));
  } catch {
    return null;
  }
}

export function writeDraft(key: string, raw: string | null) {
  try {
    if (raw === null) sessionStorage.removeItem(draftStorageKey(key));
    else sessionStorage.setItem(draftStorageKey(key), raw);
  } catch {
    // A blocked or full browser store only means there is no draft to restore.
  }
}

/** Called on sign-out so the next person on this tab cannot restore someone else's text. */
export function clearDrafts() {
  try {
    for (const key of Object.keys(sessionStorage)) if (key.startsWith(PREFIX)) sessionStorage.removeItem(key);
  } catch {
    // Nothing was stored.
  }
}
