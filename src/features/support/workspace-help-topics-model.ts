import { can, type WorkspaceContext } from "@/lib/permissions";

type Topic = { id: string; permission?: string; href?: string };

/** Written answers shipped with the product. Each one describes behaviour the workspace already has. */
const topics = {
  faq: [
    { id: "cannotSee" },
    { id: "readOnly" },
    { id: "language", href: "/app/profile" },
    { id: "password", href: "/app/profile" },
    { id: "invite", permission: "team.manage", href: "/app/team" },
    { id: "export", permission: "reports.export", href: "/app/exports" },
    { id: "editQuote", permission: "quotations.read", href: "/app/quotations" },
    { id: "whatsapp" },
  ],
  integrations: [
    { id: "websiteForm", permission: "integrations.manage", href: "/app/marketing" },
    { id: "metaLeads", permission: "integrations.manage", href: "/app/marketing" },
    { id: "email", permission: "integrations.manage", href: "/app/settings/integrations" },
  ],
  troubleshooting: [
    { id: "dealStage", permission: "deals.read" },
    { id: "saveConflict" },
    { id: "importRows", permission: "leads.import", href: "/app/leads/import" },
    { id: "formLeads", permission: "integrations.manage", href: "/app/marketing" },
    { id: "metaMissing", permission: "integrations.manage", href: "/app/marketing" },
    { id: "emailMissing", permission: "integrations.manage", href: "/app/settings/integrations" },
  ],
} as const satisfies Record<string, readonly Topic[]>;

export const helpTopicGroups = Object.keys(topics) as (keyof typeof topics)[];

export function workspaceHelpTopics(ctx: WorkspaceContext, group: keyof typeof topics): Topic[] {
  if (ctx.accessLevel === "none") return [];
  return (topics[group] as readonly Topic[]).filter((topic) => !topic.permission || can(ctx, topic.permission));
}
