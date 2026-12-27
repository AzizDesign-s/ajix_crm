const recordRoutes = {
  lead: "leads",
  contact: "contacts",
  company: "companies",
  deal: "deals",
  quotation: "quotations",
  product: "products",
  activity: "activities",
} as const;

export function recordCopyPath(locale: string, kind: string, id: string): string | null {
  if (locale !== "en" && locale !== "ar") return null;
  if (!Object.hasOwn(recordRoutes, kind)) return null;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) return null;
  return "/" + locale + "/app/" + recordRoutes[kind as keyof typeof recordRoutes] + "/" + id;
}
