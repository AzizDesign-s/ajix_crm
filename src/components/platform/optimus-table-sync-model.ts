import { z } from "zod";
const keys = {
  modules: ["module", "category", "status", "usage", "dependencies", "actions"],
  announcements: ["title", "status", "kind", "audience", "schedule", "actions"],
  organizations: ["organization", "status", "package", "subscription", "storage", "created", "actions"],
  billing: ["invoice", "workspace", "status", "total", "balance", "issue", "due", "actions"],
  subscriptions: ["workspace", "package", "status", "amount", "date", "actions"],
  audit: ["time", "scope", "actor", "action", "organization", "details"],
} as const;
export const optimusSyncTable = z.enum([
  "modules",
  "announcements",
  "organizations",
  "billing",
  "subscriptions",
  "audit",
]);
export const optimusTablePermission = {
  modules: "modules.read",
  announcements: "announcements.manage",
  organizations: "organizations.read",
  billing: "billing.read",
  subscriptions: "subscriptions.read",
  audit: "audit.read",
} as const;
const requiredKeys: Record<OptimusSyncTable, readonly string[]> = {
  modules: ["module", "actions"],
  announcements: ["title", "actions"],
  organizations: ["organization"],
  billing: ["invoice", "actions"],
  subscriptions: ["workspace", "actions"],
  audit: ["action", "details"],
};
export type OptimusSyncTable = z.infer<typeof optimusSyncTable>;

export function optimusTableSyncState(table: OptimusSyncTable) {
  const required = requiredKeys[table];
  const column = z.enum(keys[table]);
  const columns = z
    .array(column)
    .max(keys[table].length)
    .refine((list) => new Set(list).size === list.length);
  return z
    .object({
      revision: z.number().int().min(0).max(2147483646),
      layout: z
        .object({ order: columns, hidden: columns, pinned: column.nullable() })
        .strict()
        .refine(
          (layout) =>
            !layout.hidden.some((key) => required.includes(key)) &&
            (!layout.pinned || !layout.hidden.includes(layout.pinned)),
        ),
    })
    .strict();
}

export function preferredTableLayout(browser: string, legacy: string, cloud?: { revision: number; layout: object }) {
  return browser || (cloud && cloud.revision > 0 ? JSON.stringify(cloud.layout) : legacy);
}
