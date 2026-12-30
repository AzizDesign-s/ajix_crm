import type { PageAction } from "./page-actions-model";
import type { SectionNavEntry } from "./section-nav-model";

export type SearchPage = { href: string; label: string; area: string };

/** Other words people type for a page, in both languages, so "target" finds Goals and "invoice" finds Billing. */
const words: Record<string, string[]> = {
  "/app/reports/goals": ["goal", "goals", "target", "targets", "sales target", "quota", "هدف", "أهداف"],
  "/app/reports/forecast": ["forecast", "prediction", "expected sales", "توقعات"],
  "/app/reports/builder": ["custom report", "build report", "تقرير مخصص"],
  "/app/leads/import": ["upload", "excel", "csv", "spreadsheet", "استيراد"],
  "/app/contacts/import": ["upload", "excel", "csv", "spreadsheet", "استيراد"],
  "/app/companies/import": ["upload", "excel", "csv", "spreadsheet", "استيراد"],
  "/app/deals/import": ["upload", "excel", "csv", "spreadsheet", "استيراد"],
  "/app/products/import": ["upload", "excel", "csv", "spreadsheet", "استيراد"],
  "/app/leads/duplicates": ["duplicate", "merge", "same person", "مكرر", "دمج"],
  "/app/leads/aging": ["old leads", "waiting", "age"],
  "/app/products/price-lists": ["price", "prices", "price list", "أسعار"],
  "/app/team/hierarchy": ["org chart", "reporting line", "manager", "هيكل"],
  "/app/team": ["employee", "employees", "staff", "users", "invite", "موظف", "موظفون"],
  "/app/billing": ["invoice", "invoices", "payment", "subscription", "package", "plan", "فاتورة", "فواتير", "اشتراك"],
  "/app/billing/history": ["invoice", "invoices", "payments", "فواتير"],
  "/app/invoices": [
    "invoice",
    "invoices",
    "payment",
    "payments",
    "unpaid",
    "overdue",
    "receipt",
    "فاتورة",
    "فواتير",
    "دفعة",
  ],
  "/app/quotations": ["quote", "quotes", "offer", "proposal", "عرض"],
  "/app/approvals": ["approve", "approval", "discount", "موافقة"],
  "/app/activities": ["task", "tasks", "to do", "follow up", "مهام"],
  "/app/calendar": ["meeting", "meetings", "appointment", "اجتماع"],
  "/app/communication": ["call", "calls", "email", "whatsapp", "مكالمات"],
  "/app/documents": ["file", "files", "attachment", "upload", "ملفات"],
  "/app/support": ["help", "ticket", "problem", "مساعدة", "تذكرة"],
  "/app/marketing": ["campaign", "website form", "ads", "حملة"],
  "/app/security": ["password", "two-step sign-in", "sessions", "كلمة المرور"],
  "/app/profile": ["my account", "photo", "language", "حسابي"],
};
export function searchWords(href: string) {
  return words[href.split(/[?#]/)[0]!];
}

/** Pages one level below the side menu that this person may open, each listed once. */
export function searchPages(
  sections: readonly SectionNavEntry[],
  actions: readonly PageAction[],
  areaLabel: (area: string) => string,
): SearchPage[] {
  const pages = new Map<string, SearchPage>();
  for (const section of sections)
    for (const page of section.pages)
      // Settings have their own group in the search.
      if (page.tab && section.area !== "/app/settings" && !page.path.includes("*"))
        pages.set(page.path, { href: page.path, label: page.label, area: section.label });
  for (const action of actions)
    if (/^\/app\/[a-z-]+\/[a-z-]+$/.test(action.href) && !action.href.endsWith("/new") && !pages.has(action.href))
      pages.set(action.href, { href: action.href, label: action.label, area: areaLabel(action.area) });
  return [...pages.values()].filter((page) => !page.href.startsWith("/app/settings/"));
}
