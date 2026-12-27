import { expect, it } from "vitest";
import {
  filterLoadedActivityComments,
  shouldClearActivityCommentDraft,
  type ActivityComment,
} from "@/features/activities/activity-comment-model";
const base = { author_id: null, author: null, created_at: "2026-12-23", updated_at: "2026-12-23" };
const rows: ActivityComment[] = [
  { ...base, id: "1", body: "Confirm Project", mine: false },
  { ...base, id: "2", body: "Project notes", mine: true },
  { ...base, id: "3", body: "مرحبا", mine: true },
];
it("filters only loaded comment text, preserves order and supports Arabic", () => {
  expect(filterLoadedActivityComments(rows, " PROJECT ", false, "en")).toEqual(rows.slice(0, 2));
  expect(filterLoadedActivityComments(rows, "project", true, "en")).toEqual([rows[1]]);
  expect(filterLoadedActivityComments(rows, "مرحبا", false, "ar")).toEqual([rows[2]]);
  expect(filterLoadedActivityComments(rows, ".*", false, "en")).toEqual([]);
});
it("preserves unrelated drafts when removing a comment", () => {
  expect(shouldClearActivityCommentDraft("remove", "1", undefined)).toBe(false);
  expect(shouldClearActivityCommentDraft("remove", "1", "2")).toBe(false);
  expect(shouldClearActivityCommentDraft("remove", "1", "1")).toBe(true);
  expect(shouldClearActivityCommentDraft("add", undefined, undefined)).toBe(true);
  expect(shouldClearActivityCommentDraft("edit", "1", "1")).toBe(true);
});
