import { needsSafeDirectory } from "@/features/crm/workspace-safe-directory-model";
import { priceListAccess } from "@/features/products/price-list-model";
import { canSeeWorkspaceForecast } from "@/features/reports/currency-forecast-model";
import {
  canShowDirectoryBuilder,
  canShowQuotationApprovalBuilder,
  canShowGroupedBuilder,
} from "@/features/reports/workspace-custom-report-builder-model";
import { availableMarketingDimensions } from "@/features/marketing/marketing-report-model";
import { SETTINGS_SECTIONS } from "@/features/settings/settings-sections";
import { teamInsightsAccess } from "@/features/team/workspace-team-insights-model";
import { visibleWorkspaceFields } from "@/lib/workspace-list-visibility";
import { can, hasModule, type WorkspaceContext } from "@/lib/permissions";

type Page = {
  /** "*" stands for one record identifier. */
  path: string;
  label: string;
  /** Pages without a rule are reached from a button or a record, so they get a trail but no tab. */
  tab?: (ctx: WorkspaceContext, verified: boolean) => boolean;
};
type Section = { area: string; label: string; pages: readonly Page[] };

/** Second-level pages by module. Each rule repeats the check the page itself makes. */
export const workspaceSectionPages: readonly Section[] = [
  {
    area: "/app/leads",
    label: "nav.leads",
    pages: [
      { path: "/app/leads/board", label: "leads.board", tab: (ctx) => !needsSafeDirectory(ctx) },
      {
        path: "/app/leads/aging",
        label: "workspaceLeadAge.title",
        tab: (ctx) => visibleWorkspaceFields(ctx, "lead", ["created_at", "full_name", "status_id"]).length === 3,
      },
      { path: "/app/leads/duplicates", label: "leads.duplicates", tab: (ctx) => !needsSafeDirectory(ctx) },
    ],
  },
  {
    area: "/app/deals",
    label: "nav.deals",
    pages: [
      {
        path: "/app/deals/board",
        label: "nav.pipeline",
        tab: (ctx) => hasModule(ctx, "pipelines") && !needsSafeDirectory(ctx),
      },
    ],
  },
  {
    area: "/app/products",
    label: "nav.products",
    pages: [
      {
        path: "/app/products/price-lists",
        label: "workspacePriceLists.title",
        tab: (ctx) => priceListAccess(ctx).view,
      },
    ],
  },
  {
    area: "/app/activities",
    label: "nav.activities",
    pages: [
      { path: "/app/activities/board", label: "taskBoard.title", tab: () => true },
      { path: "/app/activities/*/checklist", label: "taskChecklist.title" },
    ],
  },
  {
    area: "/app/reports",
    label: "nav.reports",
    pages: [
      {
        path: "/app/reports/builder",
        label: "sectionNav.builder",
        tab: (ctx) =>
          ["leads.read", "activities.read", "deals.read"].some((permission) => can(ctx, permission)) ||
          canShowQuotationApprovalBuilder(ctx) ||
          canShowDirectoryBuilder(ctx, "contacts") ||
          canShowDirectoryBuilder(ctx, "companies") ||
          canShowGroupedBuilder(ctx, "products_status"),
      },
      { path: "/app/reports/goals", label: "reportExtras.goals", tab: () => true },
      { path: "/app/reports/definitions", label: "metricDefinitions.title", tab: () => true },
      { path: "/app/reports/aging", label: "pipelineStageTiming.title", tab: (ctx) => can(ctx, "deals.read") },
      { path: "/app/reports/forecast", label: "workspaceForecast.title", tab: (ctx) => canSeeWorkspaceForecast(ctx) },
    ],
  },
  {
    area: "/app/marketing",
    label: "nav.marketing",
    pages: [
      {
        path: "/app/marketing/report",
        label: "marketingReport.title",
        tab: (ctx) => availableMarketingDimensions(ctx).length > 0,
      },
      { path: "/app/marketing/utm", label: "sectionNav.utm", tab: () => true },
    ],
  },
  {
    area: "/app/team",
    label: "nav.team",
    pages: [
      { path: "/app/team/insights", label: "workspaceTeamInsights.title", tab: (ctx) => teamInsightsAccess(ctx) },
      {
        path: "/app/team/hierarchy",
        label: "workspaceReportingHierarchy.title",
        tab: (ctx, verified) => verified && can(ctx, "team.manage"),
      },
      { path: "/app/team/bulk-invitations", label: "workspaceBulkInvitation.title" },
      { path: "/app/team/restricted-invitations", label: "sectionNav.restrictedInvitations" },
      { path: "/app/team/leadership/*", label: "workspaceTeamLeadership.title" },
      { path: "/app/team/*", label: "workspaceEmployeeDetail.title" },
    ],
  },
  {
    area: "/app/roles",
    label: "nav.roles",
    pages: [
      {
        path: "/app/roles/compare",
        label: "workspaceRoleComparison.title",
        tab: (ctx, verified) => verified && can(ctx, "roles.manage"),
      },
    ],
  },
  {
    area: "/app/billing",
    label: "nav.billing",
    pages: [{ path: "/app/billing/history", label: "billingHistory.title", tab: () => true }],
  },
  {
    area: "/app/security",
    label: "sectionNav.security",
    pages: [
      {
        path: "/app/security/support-history",
        label: "sectionNav.supportHistory",
        tab: (ctx) => can(ctx, "settings.manage") || can(ctx, "audit.read"),
      },
    ],
  },
  {
    area: "/app/help",
    label: "nav.helpCenter",
    pages: [{ path: "/app/help/updates", label: "sectionNav.updates", tab: () => true }],
  },
  {
    area: "/app/settings",
    label: "nav.settings",
    pages: SETTINGS_SECTIONS.map(({ key, labelKey }) => ({
      path: "/app/settings/" + key,
      label: "settings." + labelKey,
    })),
  },
];

export type SectionNavEntry = {
  area: string;
  label: string;
  pages: { path: string; label: string; tab: boolean }[];
};

export function workspaceSections(
  ctx: WorkspaceContext,
  verified: boolean,
  label: (key: string) => string,
): SectionNavEntry[] {
  if (ctx.accessLevel === "none") return [];
  return workspaceSectionPages.map((section) => ({
    area: section.area,
    label: label(section.label),
    pages: section.pages.map((page) => ({
      path: page.path,
      label: label(page.label),
      tab: page.tab?.(ctx, verified) === true,
    })),
  }));
}
