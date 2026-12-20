import { expect, test } from "vitest";
import { automationPreviewDraftId, automationPreviewRows } from "@/features/platform/automation-preview-model";

const id = "550e8400-e29b-41d4-a716-446655440000";
const row = {
  id,
  draft_name: "Renewals",
  deadline_days: 7,
  matched_count: 0,
  previewed_at: "2026-12-19T09:00:00+00:00",
};

test("history preserves zero matches as a successful preview", () => {
  expect(automationPreviewRows.parse([row])).toEqual([row]);
});

test("rejects malformed draft IDs and impossible preview counts", () => {
  expect(automationPreviewDraftId.safeParse("not-a-draft").success).toBe(false);
  expect(automationPreviewRows.safeParse([{ ...row, matched_count: -1 }]).success).toBe(false);
  expect(automationPreviewRows.safeParse([{ ...row, deadline_days: 9 }]).success).toBe(false);
});
