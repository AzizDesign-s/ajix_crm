import { buildQueryString, escapeSearch, type SearchParams } from "@/lib/list-params";
import { canPlatform, type PlatformAccess } from "@/lib/permissions";

export const platformSearchSources = [
  {
    key: "organizations",
    permission: "organizations.read",
    table: "organizations",
    label: "name",
    url: "/admin/organizations/",
  },
  { key: "packages", permission: "packages.manage", table: "packages", label: "name", url: "/admin/packages/" },
  {
    key: "billing",
    permission: "billing.read",
    table: "billing_invoices",
    label: "invoice_number",
    url: "/admin/billing/",
  },
] as const;
export type PlatformSearchSource = (typeof platformSearchSources)[number];

export function searchablePlatformSources(access: PlatformAccess) {
  return platformSearchSources.filter((source) => canPlatform(access, source.permission));
}

export function platformSearchQuery(raw: SearchParams) {
  if (typeof raw.q !== "string") return { input: "", pattern: "", requested: raw.q !== undefined };
  const input = raw.q.trim().slice(0, 80);
  // Reject a term with no letters, digits or symbols left after removing PostgREST separators.
  const escaped = escapeSearch(input);
  const usable = input.length >= 2 && /[\p{L}\p{N}]/u.test(input) && escaped.trim().length >= 2;
  return { input, pattern: usable ? "%" + escaped + "%" : "", requested: true };
}

export const platformSearchCopy = (locale: string) =>
  locale === "ar"
    ? {
        search: "البحث في الصفحات والسجلات",
        organizations: "المؤسسات",
        packages: "الباقات",
        billing: "الفواتير",
        all: "عرض كل نتائج السجلات",
        unavailable: "تعذر تحميل بعض نتائج السجلات.",
        noMatches: "لا توجد سجلات مطابقة.",
      }
    : {
        search: "Search pages and records",
        organizations: "Organizations",
        packages: "Packages",
        billing: "Invoices",
        all: "View all record results",
        unavailable: "Some record results couldn’t load.",
        noMatches: "No matching records.",
      };

export function platformSearchListHref(term: string) {
  return "/admin/search" + buildQueryString({}, { q: term });
}
