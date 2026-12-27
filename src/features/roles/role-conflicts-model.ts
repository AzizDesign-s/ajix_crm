import type { FieldAccess, RecordScope } from "@/lib/permissions";

type Definition = { key: string };
type Rule = { entity: string; field: string; access: FieldAccess };
export type RoleConflict = {
  kind: "needsRead" | "widerThanRead" | "unavailable" | "beyondYours" | "fieldWithoutRecord" | "fieldBeyondYours";
  /** The permission key, or entity.field for field rules. */
  subject: string;
  related?: string;
  /** Blocking problems stop the role from being saved; the others only make a permission useless. */
  blocking: boolean;
  fix?: { type: "grant"; key: string; scope: RecordScope } | { type: "removeRule"; entity: string; field: string };
};

const order: Record<RecordScope, number> = { own: 0, team: 1, all: 2 };
const severity: Record<FieldAccess, number> = { edit: 0, read: 1, hidden: 2 };
const entityArea: Record<string, string> = {
  lead: "leads",
  contact: "contacts",
  company: "companies",
  deal: "deals",
  product: "products",
  quotation: "quotations",
  activity: "activities",
  employee: "team",
};

/** Explains combinations that the database accepts but that do not work as they look, and the ones it refuses. */
export function roleConflicts({
  definitions,
  grants,
  rules,
  viewer,
}: {
  /** Permissions available in this workspace's package. */
  definitions: readonly Definition[];
  grants: Readonly<Record<string, RecordScope | "">>;
  rules: readonly Rule[];
  viewer: { superuser: boolean; scopes: Readonly<Record<string, RecordScope>>; rules: readonly Rule[] };
}): RoleConflict[] {
  const known = new Set(definitions.map(({ key }) => key));
  const found: RoleConflict[] = [];
  const mayGrant = (key: string, scope: RecordScope) =>
    viewer.superuser || (viewer.scopes[key] !== undefined && order[viewer.scopes[key]] >= order[scope]);
  for (const [key, scope] of Object.entries(grants)) {
    if (!scope) continue;
    if (!known.has(key)) {
      found.push({ kind: "unavailable", subject: key, blocking: false });
      continue;
    }
    if (!mayGrant(key, scope)) found.push({ kind: "beyondYours", subject: key, blocking: true });
    const read = key === "products.cost_update" ? "products.cost_read" : key.split(".")[0] + ".read";
    if (read === key || !known.has(read)) continue;
    const readScope = grants[read] || null;
    const fix = mayGrant(read, scope) ? ({ type: "grant", key: read, scope } as const) : undefined;
    if (!readScope) found.push({ kind: "needsRead", subject: key, related: read, blocking: false, fix });
    else if (order[scope] > order[readScope])
      found.push({ kind: "widerThanRead", subject: key, related: read, blocking: false, fix });
  }
  for (const rule of rules) {
    const read = (entityArea[rule.entity] ?? rule.entity) + ".read";
    if (rule.access !== "edit" && known.has(read) && !grants[read])
      found.push({
        kind: "fieldWithoutRecord",
        subject: `${rule.entity}.${rule.field}`,
        related: read,
        blocking: false,
        fix: { type: "removeRule", entity: rule.entity, field: rule.field },
      });
  }
  if (!viewer.superuser)
    for (const own of viewer.rules) {
      if (own.access === "edit") continue;
      const target = rules.find((rule) => rule.entity === own.entity && rule.field === own.field)?.access ?? "edit";
      if (severity[target] < severity[own.access])
        found.push({ kind: "fieldBeyondYours", subject: `${own.entity}.${own.field}`, blocking: true });
    }
  return found.sort((a, b) => Number(b.blocking) - Number(a.blocking));
}
