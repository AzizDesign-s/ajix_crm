import { z } from "zod";

export const guideKinds = [
  "notice",
  "due",
  "leads",
  "approvals",
  "tickets",
  "organizations",
  "overdueInvoices",
] as const;
export type GuideKind = (typeof guideKinds)[number];

export const guideFactSchema = z.object({
  kind: z.enum(guideKinds),
  count: z.number().int().positive(),
  /** More exist than were counted. */
  more: z.boolean().optional(),
  /** The newest notice's own words. */
  text: z.string().max(300).optional(),
  href: z.string().regex(/^\/(?!\/)/),
});
export const guideBriefSchema = z.object({ unread: z.number().int().min(0), facts: z.array(guideFactSchema) });
export type GuideFact = z.infer<typeof guideFactSchema>;
export type GuideBrief = z.infer<typeof guideBriefSchema>;

const home: Partial<Record<GuideKind, string>> = {
  leads: "/app/leads",
  due: "/app/my-day",
  approvals: "/app/approvals",
  tickets: "/admin/support",
  organizations: "/admin/organizations",
  overdueInvoices: "/admin/billing",
};

/** What the page is about comes first; the rest keeps the order of urgency it arrived in. */
export function factsForPage(facts: readonly GuideFact[], pathname: string): GuideFact[] {
  const here = (fact: GuideFact) => {
    const base = home[fact.kind];
    return base !== undefined && (pathname === base || pathname.startsWith(base + "/"));
  };
  return [...facts.filter(here), ...facts.filter((fact) => !here(fact))];
}

/** Something arrived since the last look, as opposed to being there already. */
export const newsArrived = (before: GuideBrief | null, now: GuideBrief) =>
  before !== null &&
  now.facts.some((fact) => fact.count > (before.facts.find((f) => f.kind === fact.kind)?.count ?? 0));
