import { expect, it } from "vitest";
import { campaignStatusChange } from "@/features/marketing/campaign-status-model";

const campaign = "78fb8f23-5964-4128-b07b-d0f13efa286c";
it("accepts explicit changes between CRM campaign statuses", () => {
  expect(campaignStatusChange.parse({ campaign, previous: "draft", next: "active" })).toEqual({
    campaign,
    previous: "draft",
    next: "active",
  });
  expect(campaignStatusChange.safeParse({ campaign, previous: "active", next: "paused" }).success).toBe(true);
  expect(campaignStatusChange.safeParse({ campaign, previous: "paused", next: "completed" }).success).toBe(true);
});
it("does not submit unchanged or unknown statuses", () => {
  expect(campaignStatusChange.safeParse({ campaign, previous: "active", next: "active" }).success).toBe(false);
  expect(campaignStatusChange.safeParse({ campaign, previous: "active", next: "unknown" }).success).toBe(false);
});
