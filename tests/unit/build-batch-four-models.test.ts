import { describe, expect, it } from "vitest";
import { billingContactInput, historyPage } from "@/features/billing/billing-contact-model";
import { conversionRate, insightPeriod } from "@/features/deals/pipeline-insight-model";
import { timelineDisplayRows } from "@/features/records/timeline-filter-model";
import { supportDraftCategory } from "@/features/support/workspace-ticket-list-model";

describe("batch four models", () => {
  it("accepts only offered periods and avoids a rate without deals", () => {
    expect(["30", "365", "31", undefined].map(insightPeriod)).toEqual([30, 365, 90, 90]);
    expect(conversionRate(0, 0)).toBeNull();
    expect(conversionRate(1, 4)).toBe(0.25);
  });
  it("requires a name and a real email for billing", () => {
    const base = { name: "Accounts", email: "a@example.test", phone: "", address: "", city: "" };
    expect(billingContactInput.safeParse(base).success).toBe(true);
    expect(billingContactInput.safeParse({ ...base, email: "a@b" }).success).toBe(false);
    expect(billingContactInput.safeParse({ ...base, name: " " }).success).toBe(false);
    expect(["2", "0", "1.5", "x"].map(historyPage)).toEqual([2, 1, 1, 1]);
  });
  it("prefills a support category only from a matching link", () => {
    expect(supportDraftCategory("bug", "bug")).toBe("bug");
    expect(supportDraftCategory("bug", "billing")).toBe("general");
    expect(supportDraftCategory("technical", "technical")).toBe("general");
  });
  it("shows a comment with its activity and author", () => {
    const [row] = timelineDisplayRows(
      [
        {
          kind: "comment",
          id: "c",
          at: "2026-12-26T10:00:00Z",
          subtype: null,
          title: "Call back",
          body: "Done",
          status: null,
          actor_id: "u",
          changes: null,
        },
      ],
      { u: "Sara" },
      { notes: "Note", system: "System", activityType: (type) => type },
    );
    expect(row).toMatchObject({ kind: "comment", title: "Call back", body: "Done", actor: "Sara" });
  });
});
