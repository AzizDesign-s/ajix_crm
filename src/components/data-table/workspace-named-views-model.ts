import { readWorkspaceListView, type WorkspaceListEntity, type WorkspaceListView } from "./workspace-list-view-model";

export const namedViewLimit = 5;
export type NamedWorkspaceView = { id: string; name: string; view: WorkspaceListView };
export type PresetChange =
  | { kind: "save"; id: string; name: string; view: WorkspaceListView }
  | { kind: "rename"; id: string; name: string }
  | { kind: "remove"; id: string };
const safeId = /^[a-z0-9_-]{1,40}$/i;
export function namedWorkspaceViewsKey(scope: string) {
  return "ajix-workspace-named-views:v1:" + scope;
}
function validName(name: string) {
  const normalized = name.normalize("NFC").trim().replace(/ +/g, " ");
  return normalized.length <= 40 && /^[\p{L}\p{M}][\p{L}\p{M}\p{N} _-]*$/u.test(normalized) ? normalized : null;
}

export function readNamedWorkspaceViews(entity: WorkspaceListEntity, raw: string | null): NamedWorkspaceView[] | null {
  if (raw === null) return [];
  if (raw.length > 16384) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed) || parsed.length > namedViewLimit) return null;
    const rows: NamedWorkspaceView[] = [];
    for (const row of parsed) {
      if (
        row === null ||
        typeof row !== "object" ||
        typeof row.id !== "string" ||
        !safeId.test(row.id) ||
        typeof row.name !== "string"
      )
        return null;
      const name = validName(row.name);
      const view = readWorkspaceListView(entity, JSON.stringify(row.view ?? null));
      if (
        !name ||
        !view ||
        rows.some((existing) => existing.id === row.id || existing.name.toLowerCase() === name.toLowerCase())
      )
        return null;
      rows.push({ id: row.id, name, view });
    }
    return rows;
  } catch {
    return null;
  }
}

export function changeNamedWorkspaceViews(
  entity: WorkspaceListEntity,
  rows: NamedWorkspaceView[],
  action: PresetChange,
) {
  const name = action.kind === "remove" ? null : validName(action.name);
  if (action.kind !== "remove" && !name) return { error: "name" } as const;
  if (name && rows.some((row) => row.id !== action.id && row.name.toLowerCase() === name.toLowerCase()))
    return { error: "duplicate" } as const;
  let next: NamedWorkspaceView[];
  if (action.kind === "save") {
    const view = readWorkspaceListView(entity, JSON.stringify(action.view));
    if (rows.length >= namedViewLimit) return { error: "limit" } as const;
    if (!name || !view || !safeId.test(action.id) || rows.some((row) => row.id === action.id))
      return { error: "unavailable" } as const;
    next = [...rows, { id: action.id, name, view }];
  } else {
    if (!rows.some((row) => row.id === action.id)) return { error: "unavailable" } as const;
    next =
      action.kind === "remove"
        ? rows.filter((row) => row.id !== action.id)
        : rows.map((row) => (row.id === action.id && name ? { ...row, name } : row));
  }
  return { rows: next } as const;
}
export type NamedAccountViewItem = { id: string; name: string; available: boolean };
const accountId = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function namedAccountViewName(raw: string): string | null {
  const normalized = validName(raw);
  return normalized && !accountId.test(normalized) ? normalized : null;
}

/** Account listings contain names and availability, but no filter values. */
export function readNamedAccountRows(raw: unknown): NamedAccountViewItem[] | null {
  if (!Array.isArray(raw) || raw.length > namedViewLimit) return null;
  const rows: NamedAccountViewItem[] = [];
  for (const row of raw) {
    if (
      !row ||
      typeof row !== "object" ||
      Object.keys(row).sort().join(",") !== "available,id,name" ||
      typeof row.id !== "string" ||
      !accountId.test(row.id) ||
      typeof row.name !== "string" ||
      namedAccountViewName(row.name) !== row.name ||
      typeof row.available !== "boolean" ||
      rows.some((item) => item.id === row.id || item.name.toLowerCase() === row.name.toLowerCase())
    )
      return null;
    rows.push({ id: row.id, name: row.name, available: row.available });
  }
  return rows;
}
