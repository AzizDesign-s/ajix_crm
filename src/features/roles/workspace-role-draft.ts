import { scopeCovers, type FieldAccess, type RecordScope, type WorkspaceContext } from "@/lib/permissions";

type DraftViewer = Pick<WorkspaceContext, "role" | "permissions" | "fieldPermissions">;
type Source = {
  id: string;
  name: string;
  description: string | null;
  rank: number;
  is_superuser: boolean;
  role_permissions: { permission_key: string; scope: RecordScope }[];
  field_permissions: { entity: string; field: string; access: FieldAccess }[];
};
type DraftSource = Pick<Source, "id" | "rank" | "is_superuser">;
type Permission = { key: string; supports_scope: boolean };
const entities = new Set(["lead", "contact", "company", "deal", "product", "quotation"]);
const listedFields: Record<string, readonly string[]> = {
  activity: ["outcome", "participants"],
  employee: ["employee_code", "work_phone"],
};
const severity = { edit: 0, read: 1, hidden: 2 };
export function mayDraftRole(source: DraftSource, viewer: DraftViewer["role"]) {
  return (
    !source.is_superuser &&
    (viewer.is_superuser || (viewer.rank > 0 && (source.id === viewer.id || source.rank < viewer.rank)))
  );
}

export function draftWorkspaceRole(source: Source, viewer: DraftViewer, enabled: Permission[]) {
  if (!mayDraftRole(source, viewer.role)) return null;
  const catalogue = new Map(enabled.map((definition) => [definition.key, definition]));
  const grants: Record<string, RecordScope> = {};
  let omittedGrants = 0;
  for (const { permission_key: key, scope } of source.role_permissions) {
    const definition = catalogue.get(key);
    if (
      !definition ||
      (!definition.supports_scope && scope !== "all") ||
      (!viewer.role.is_superuser && !scopeCovers(viewer.permissions[key] ?? null, scope))
    ) {
      omittedGrants++;
      continue;
    }
    grants[key] = scope;
  }
  const restrictions = new Map<string, { entity: string; field: string; access: FieldAccess }>();
  for (const rule of [...source.field_permissions, ...(!viewer.role.is_superuser ? viewer.fieldPermissions : [])]) {
    if (rule.access === "edit") continue;
    // Do not silently drop a restriction the established role workflow cannot validate.
    if (
      !(entities.has(rule.entity) || listedFields[rule.entity]?.includes(rule.field)) ||
      !/^[a-z_]{1,60}$/.test(rule.field)
    )
      return null;
    const key = `${rule.entity}.${rule.field}`;
    const previous = restrictions.get(key);
    if (!previous || severity[rule.access] > severity[previous.access]) restrictions.set(key, rule);
  }
  return {
    sourceName: source.name,
    description: source.description ?? "",
    rank: Math.max(0, Math.min(99, source.rank, viewer.role.is_superuser ? 99 : viewer.role.rank - 1)),
    grants,
    omittedGrants,
    fieldRules: [...restrictions.values()],
    isSystem: false,
    isSuperuser: false,
  };
}
