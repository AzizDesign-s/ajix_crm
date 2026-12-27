import { expect, it } from "vitest";
import { campaignSchema } from "@/lib/validation/schemas";
import {
  campaignDates,
  campaignScheduleChange,
  orderedCampaignDates,
} from "@/features/marketing/campaign-schedule-model";

const campaign = "78fb8f23-5964-4128-b07b-d0f13efa286c";
const previous = { starts_on: null, ends_on: null };
it("allows optional and same-day civil dates without inventing a time zone", () => {
  expect(
    campaignScheduleChange.safeParse({ campaign, previous, next: { starts_on: "2026-12-28", ends_on: "2026-12-28" } })
      .success,
  ).toBe(true);
  expect(
    campaignScheduleChange.safeParse({ campaign, previous, next: { starts_on: "2026-12-28", ends_on: null } }).success,
  ).toBe(true);
  expect(orderedCampaignDates(null, "2026-12-28")).toBe(true);
});
it("rejects impossible, reversed or unchanged dates and accepts clearing existing dates", () => {
  expect(campaignDates.safeParse({ starts_on: "2026-02-30", ends_on: null }).success).toBe(false);
  expect(
    campaignScheduleChange.safeParse({ campaign, previous, next: { starts_on: "2026-12-30", ends_on: "2026-12-28" } })
      .success,
  ).toBe(false);
  expect(campaignScheduleChange.safeParse({ campaign, previous, next: previous }).success).toBe(false);
  expect(
    campaignScheduleChange.safeParse({ campaign, previous: { starts_on: "2026-12-28", ends_on: null }, next: previous })
      .success,
  ).toBe(true);
});

it("applies the same period rule at campaign creation", () => {
  const base = { name: "Fictional campaign", channel: "website", status: "draft" };
  expect(campaignSchema.safeParse({ ...base, starts_on: "2026-12-28", ends_on: "2026-12-29" }).success).toBe(true);
  expect(campaignSchema.safeParse({ ...base, starts_on: "2026-12-30", ends_on: "2026-12-29" }).success).toBe(false);
  expect(campaignSchema.safeParse({ ...base, starts_on: "2026-02-30" }).success).toBe(false);
  expect(campaignSchema.safeParse(base).success).toBe(true);
});
