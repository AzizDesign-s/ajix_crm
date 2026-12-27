import { SYSTEM_MODULES, type RecordScope } from "@/lib/permissions";

export type RoleComparisonHeader = { id: string; name: string; rank: number; is_superuser: boolean };
export type ComparisonViewer = { id: string; rank: number; is_superuser: boolean };
export type SavedFieldAccess = "hidden" | "read" | "edit";
export type ComparisonRole = RoleComparisonHeader & {
  role_permissions: { permission_key: string; scope: RecordScope }[];
  field_permissions: { entity: string; field: string; access: SavedFieldAccess }[];
};
export type ComparisonPermission = { key: string; module_key: string; supports_scope: boolean };
type ActionGrant = RecordScope | "granted" | "none";
type FieldGrant = SavedFieldAccess | "default" | "superuser";
export function comparableRoles<T extends RoleComparisonHeader>(roles: T[], viewer: ComparisonViewer) {
  return roles.filter(
    (role) => viewer.is_superuser || role.id === viewer.id || (!role.is_superuser && role.rank < viewer.rank),
  );
}
export function compareRoleConfiguration(
  left: ComparisonRole,
  right: ComparisonRole,
  permissions: ComparisonPermission[],
  modules: string[],
  differencesOnly = true,
) {
  const active = new Set([...SYSTEM_MODULES, ...modules]);
  const actionMap = (role: ComparisonRole) => new Map(role.role_permissions.map((g) => [g.permission_key, g.scope]));
  const leftActions = actionMap(left);
  const rightActions = actionMap(right);
  const grant = (
    permission: ComparisonPermission,
    state: Map<string, RecordScope>,
    role: ComparisonRole,
  ): ActionGrant => {
    const scope = role.is_superuser ? "all" : state.get(permission.key);
    return !scope ? "none" : permission.supports_scope ? scope : "granted";
  };
  const groups = new Map<
    string,
    {
      active: boolean;
      actions: { key: string; left: ActionGrant; right: ActionGrant; changed: boolean }[];
    }
  >();
  for (const permission of permissions) {
    const l = grant(permission, leftActions, left),
      r = grant(permission, rightActions, right);
    if (differencesOnly && l === r) continue;
    const group = groups.get(permission.module_key) ?? { active: active.has(permission.module_key), actions: [] };
    group.actions.push({ key: permission.key, left: l, right: r, changed: l !== r });
    groups.set(permission.module_key, group);
  }
  const rules = (role: ComparisonRole) =>
    new Map(role.field_permissions.map((rule) => [`${rule.entity}.${rule.field}`, rule.access]));
  const leftRules = rules(left),
    rightRules = rules(right);
  const field = (key: string, map: Map<string, SavedFieldAccess>, role: ComparisonRole): FieldGrant =>
    role.is_superuser ? "superuser" : (map.get(key) ?? "default");
  const fields = [...new Set([...leftRules.keys(), ...rightRules.keys()])].sort().flatMap((key) => {
    const l = field(key, leftRules, left),
      r = field(key, rightRules, right);
    return differencesOnly && l === r ? [] : [{ key, left: l, right: r, changed: l !== r }];
  });
  return { groups, fields };
}
