import { describe, expect, it } from "vitest";
import {
  isSupportId,
  parseDeskList,
  replySchema,
  supportTicketPatchSchema,
  ticketStatusFields,
} from "@/features/support/desk-model";

describe("support desk", () => {
  it("uses active tickets by default and accepts All Tickets without arbitrary filters", () => {
    expect(parseDeskList({ status: "unknown", priority: "other", grant_status: "drop" })).toMatchObject({
      status: "active",
      priority: undefined,
      grantStatus: undefined,
    });
    expect(
      parseDeskList({ status: "all", priority: "urgent", category: "billing", q: "  Invoice  ", page: "2" }),
    ).toMatchObject({ status: "all", priority: "urgent", category: "billing", q: "Invoice", page: 2 });
  });
  it("checks IDs without accepting malformed hyphens", () => {
    expect(isSupportId("----------------------------------------------------")).toBe(false);
    expect(isSupportId("6b23e464-68e8-4393-9adc-9256c22f0cf4")).toBe(true);
  });
  it("keeps closure timestamps and clears resolution time on reopening", () => {
    const then = "2026-12-18T08:00:00Z";
    const now = "2026-12-18T09:00:00Z";
    expect(ticketStatusFields("resolved", "open", null, now)).toEqual({ resolved_at: now });
    expect(ticketStatusFields("closed", "resolved", then, now)).toEqual({ resolved_at: then });
    expect(ticketStatusFields("open", "closed", then, now)).toEqual({ resolved_at: null });
    expect(ticketStatusFields("resolved", "resolved", then, now)).toEqual({});
  });
  it("rejects blank replies and empty or unexpected ticket fields", () => {
    expect(
      replySchema.safeParse({ ticketId: "6b23e464-68e8-4393-9adc-9256c22f0cf4", body: "  ", internal: false }).success,
    ).toBe(false);
    expect(supportTicketPatchSchema.safeParse({}).success).toBe(false);
    expect(supportTicketPatchSchema.safeParse({ organization_id: null }).success).toBe(false);
    expect(supportTicketPatchSchema.parse({ priority: "high", resolution: "  Fixed  " }).resolution).toBe("Fixed");
  });
});
