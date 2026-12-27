import { describe, expect, it } from "vitest";
import { supportTicketListParams, supportTicketListHref } from "@/features/support/workspace-ticket-list-model";

describe("workspace ticket list", () => {
  it("parses ordinary filters and includes one extra result to detect the next page", () => {
    const p = supportTicketListParams({ status: "open", category: "billing", priority: "urgent", page: "2" });
    expect(p).toEqual({ page: 2, from: 25, to: 50, status: "open", category: "billing", priority: "urgent" });
    expect(supportTicketListHref(p, 3)).toBe("/app/support?status=open&category=billing&priority=urgent&page=3");
  });

  it("ignores unrecognized values and pagination outside the supported range", () => {
    const p = supportTicketListParams({ status: "other", category: "unknown", priority: "medium", page: "10001" });
    expect(p).toEqual({ page: 1, from: 0, to: 25, status: undefined, category: undefined, priority: undefined });
    expect(supportTicketListHref(p)).toBe("/app/support");
  });
});
