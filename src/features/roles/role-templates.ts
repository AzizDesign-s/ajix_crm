import { scopeCovers, type RecordScope } from "@/lib/permissions";

const templates = {
  generalManager: {
    scope: "all",
    read: [
      "leads",
      "contacts",
      "companies",
      "deals",
      "quotations",
      "activities",
      "calendar",
      "products",
      "reports",
      "dashboard",
      "marketing",
    ],
    write: [],
  },
  salesManager: {
    scope: "team",
    read: [
      "leads",
      "contacts",
      "companies",
      "deals",
      "quotations",
      "activities",
      "calendar",
      "reports",
      "dashboard",
      "communication",
    ],
    write: [
      "leads.create",
      "leads.update",
      "leads.assign",
      "leads.convert",
      "contacts.create",
      "contacts.update",
      "companies.create",
      "companies.update",
      "deals.create",
      "deals.update",
      "quotations.create",
      "quotations.update",
      "quotations.approve",
      "activities.create",
      "activities.update",
    ],
  },
  salesExecutive: {
    scope: "own",
    read: [
      "leads",
      "contacts",
      "companies",
      "deals",
      "quotations",
      "activities",
      "calendar",
      "dashboard",
      "communication",
    ],
    write: [
      "leads.create",
      "leads.update",
      "leads.convert",
      "contacts.create",
      "contacts.update",
      "companies.create",
      "companies.update",
      "deals.create",
      "deals.update",
      "quotations.create",
      "quotations.update",
      "activities.create",
      "activities.update",
    ],
  },
  marketingManager: {
    scope: "team",
    read: ["marketing", "leads", "reports", "activities", "calendar", "dashboard"],
    write: ["leads.update", "leads.assign", "activities.create", "activities.update"],
  },
  marketingExecutive: {
    scope: "own",
    read: ["marketing", "leads", "activities", "calendar", "dashboard"],
    write: ["activities.create", "activities.update"],
  },
  financeManager: {
    scope: "all",
    read: ["quotations", "products", "reports", "dashboard"],
    write: ["quotations.approve"],
  },
  operationsManager: {
    scope: "team",
    read: ["activities", "calendar", "dashboard", "reports", "contacts", "companies", "deals"],
    write: ["activities.create", "activities.update"],
  },
  customerSupportAgent: {
    scope: "own",
    read: ["activities", "calendar", "contacts", "companies", "communication", "dashboard"],
    write: ["activities.create", "activities.update"],
  },
  standardEmployee: {
    scope: "own",
    read: ["leads", "contacts", "companies", "deals", "activities", "calendar", "dashboard"],
    write: ["activities.create", "activities.update"],
  },
  liteEmployee: { scope: "own", read: ["activities"], write: ["activities.update"] },
  // Commercial Billing access is assigned/guarded separately, never granted by this role draft.
  billingAdministrator: { scope: "own", read: [], write: [] },
  auditor: {
    scope: "all",
    read: [
      "leads",
      "contacts",
      "companies",
      "deals",
      "quotations",
      "products",
      "activities",
      "calendar",
      "marketing",
      "reports",
      "dashboard",
      "audit",
    ],
    write: [],
  },
} as const;
export type RoleTemplateKey = keyof typeof templates;
export const ROLE_TEMPLATE_KEYS = Object.keys(templates) as RoleTemplateKey[];

type CatalogueEntry = { key: string; supports_scope: boolean };

// These read-only entry capabilities are unscoped, but their data is independently
// constrained by the guarded CRM report/dashboard RPCs or activity RLS.
const scopedReadSurfaces = new Set(["dashboard.read", "reports.read", "calendar.read"]);

/** A draft only; SQL remains the authority and no grant is persisted here. */
export function buildRoleTemplate(
  key: RoleTemplateKey,
  catalogue: readonly CatalogueEntry[],
  delegable: Readonly<Record<string, RecordScope>>,
  isSuperuser: boolean,
) {
  const { scope, read, write } = templates[key];
  const requested = new Set<string>([...read.map((module) => module + ".read"), ...write]);
  const grants: Record<string, RecordScope> = {};
  for (const permission of catalogue) {
    if (!requested.has(permission.key)) continue;
    // Only independently row-scoped read surfaces may be enabled for team/own templates.
    if (!permission.supports_scope && scope !== "all" && !scopedReadSurfaces.has(permission.key)) continue;
    const grantedScope = permission.supports_scope ? scope : "all";
    if (isSuperuser || scopeCovers(delegable[permission.key] ?? null, grantedScope))
      grants[permission.key] = grantedScope;
  }
  return grants;
}
