/** The tab of the general settings that holds a setting people search for by name. */
const parts: Record<string, string> = {
  fiscalYearStart: "hours",
  businessHours: "hours",
  vatEnabled: "quotations",
  quotePrefix: "quotations",
  defaultTerms: "quotations",
  validityDays: "quotations",
  approvalRequired: "quotations",
  quotationNumbering: "design",
  quotationDesign: "design",
};
export const settingsPart = (entry: { section: string; labelKey: string }) =>
  entry.section === "general" && Object.hasOwn(parts, entry.labelKey) ? "?part=" + parts[entry.labelKey] : "";
