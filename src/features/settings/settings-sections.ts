import { authorizedWorkspaceNavigation } from "@/config/navigation";
import { can, type WorkspaceContext } from "@/lib/permissions";

export const SETTINGS_SECTIONS = [
  { key: "general", labelKey: "general", permission: "settings.manage" },
  { key: "modules", labelKey: "modules", permission: "settings.manage" },
  { key: "pipelines", labelKey: "pipelines", permission: "pipelines.manage" },
  { key: "leads", labelKey: "leadConfig", permission: "settings.manage" },
  { key: "custom-fields", labelKey: "customFields", permission: "customization.manage" },
  { key: "record-layouts", labelKey: "recordLayouts", permission: "customization.manage" },
  { key: "integrations", labelKey: "integrations", permission: "integrations.manage" },
  { key: "subscription", labelKey: "subscription", permission: "settings.manage" },
  { key: "support-access", labelKey: "supportAccess", permission: "settings.manage" },
  { key: "audit", labelKey: "audit", permission: "audit.read" },
  { key: "data", labelKey: "dataManagement", permission: "settings.manage" },
] as const;

/** How the settings menu is divided. Every section belongs to exactly one group. */
export const SETTINGS_GROUPS = [
  { key: "workspace", sections: ["general", "modules", "subscription", "integrations"] },
  { key: "sales", sections: ["pipelines", "leads"] },
  { key: "records", sections: ["custom-fields", "record-layouts"] },
  { key: "data", sections: ["support-access", "audit", "data"] },
] as const;

/** Individual settings people look for by name, and the section that holds each one. */
const DETAILS = {
  general: [
    "logo",
    "organizationName",
    "timezone",
    "defaultLanguage",
    "fiscalYearStart",
    "businessHours",
    "vatEnabled",
    "quotePrefix",
    "defaultTerms",
    "validityDays",
    "approvalRequired",
    "quotationNumbering",
    "quotationDesign",
  ],
  subscription: ["planDetails", "storageUsed"],
  data: ["exportData"],
} as const;

export type SettingsSearchEntry = {
  section: (typeof SETTINGS_SECTIONS)[number]["key"];
  labelKey: (typeof SETTINGS_SECTIONS)[number]["labelKey"] | (typeof DETAILS)[keyof typeof DETAILS][number];
};

const RELATED = [
  "/app/security",
  "/app/notifications",
  "/app/roles",
  "/app/team",
  "/app/marketing",
  "/app/automation",
  "/app/approvals",
] as const;

/** Pages outside Settings that hold configuration, for people who may open them. */
export function relatedSettings(ctx: WorkspaceContext) {
  const open = new Set(authorizedWorkspaceNavigation(ctx).flatMap((group) => group.items.map((item) => item.href)));
  return RELATED.filter((href) => href === "/app/security" || href === "/app/notifications" || open.has(href));
}

/** Search entries for the sections this person may open, and nothing else. */
export function settingsSearchEntries(ctx: WorkspaceContext): SettingsSearchEntry[] {
  return SETTINGS_SECTIONS.filter((section) => can(ctx, section.permission)).flatMap((section) => [
    { section: section.key, labelKey: section.labelKey },
    ...(section.key in DETAILS
      ? DETAILS[section.key as keyof typeof DETAILS].map((labelKey) => ({ section: section.key, labelKey }))
      : []),
  ]);
}
