import { describe, expect, it } from "vitest";
import { isSavedViewArea, syncQuery } from "@/features/platform/saved-view-sync-model";

describe("cloud saved view filter boundary", () => {
  it("retains only structured Audit fields, never search text or organization identifiers", () => {
    expect(syncQuery("audit", "?q=private&scope=platform&organization_id=abc&actor_type=user")).toEqual({
      scope: "platform",
      actor_type: "user",
    });
  });
  it("rejects arbitrary values, duplicate keys and invalid areas", () => {
    expect(syncQuery("billing", "?status=paid&status=void&order=unsafe&q=private")).toEqual({});
    expect(isSavedViewArea("__proto__")).toBe(false);
  });
  it("keeps approved structured settings", () => {
    expect(syncQuery("subscriptions", "?cycle=annual&deadline=30&status=trialing")).toEqual({
      status: "trialing",
      cycle: "annual",
      deadline: "30",
    });
  });
});
