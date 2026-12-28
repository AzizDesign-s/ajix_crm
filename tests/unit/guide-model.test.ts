import { describe, expect, it } from "vitest";
import { invoiceDesign } from "@/features/billing/invoice-design-model";
import { factsForPage, guideBriefSchema, newsArrived, type GuideFact } from "@/features/guide/guide-model";

const notice: GuideFact = { kind: "notice", count: 2, text: "A lead was assigned to you", href: "/app/leads/1" };
const due: GuideFact = { kind: "due", count: 1, href: "/app/my-day" };
const leads: GuideFact = { kind: "leads", count: 3, href: "/app/leads" };

describe("falcon guide", () => {
  it("speaks about the current page first and keeps the rest in order", () => {
    const kinds = (path: string) => factsForPage([notice, due, leads], path).map((fact) => fact.kind);
    expect(kinds("/app")).toEqual(["notice", "due", "leads"]);
    expect(kinds("/app/leads/board")).toEqual(["leads", "notice", "due"]);
    expect(kinds("/app/leads-archive")).toEqual(["notice", "due", "leads"]);
  });

  it("only calls something news when it was not there on the last look", () => {
    const now = { unread: 2, facts: [notice, due] };
    expect(newsArrived(null, now)).toBe(false);
    expect(newsArrived(now, now)).toBe(false);
    expect(newsArrived(now, { unread: 1, facts: [{ ...notice, count: 1 }] })).toBe(false);
    expect(newsArrived(now, { unread: 3, facts: [{ ...notice, count: 3 }, due] })).toBe(true);
    expect(newsArrived(now, { unread: 2, facts: [notice, due, leads] })).toBe(true);
  });

  it("refuses links that leave the app", () => {
    for (const href of ["https://example.com", "//example.com", "javascript:alert(1)"])
      expect(guideBriefSchema.safeParse({ unread: 1, facts: [{ ...notice, href }] }).success).toBe(false);
    expect(guideBriefSchema.safeParse({ unread: 1, facts: [notice] }).success).toBe(true);
  });
});

describe("invoice design", () => {
  it("falls back to the first design for anything it does not know", () => {
    expect(invoiceDesign("minimal")).toBe("minimal");
    for (const value of [null, undefined, "", "../x", "MIDNIGHT"]) expect(invoiceDesign(value)).toBe("midnight");
  });
});
