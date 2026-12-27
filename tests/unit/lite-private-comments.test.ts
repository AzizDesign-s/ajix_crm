import { describe, expect, it } from "vitest";
import { privateTaskCommentRequest, privateTaskCommentRows } from "@/features/restricted/private-task-comment-model";
const id = "0cf5b3e4-85b8-4ace-86b9-b968f9ec3364";
describe("Lite private comments payload", () => {
  it("does not accept forged author metadata or unchecked edit requests", () => {
    const base = { workspace: id, task: id, comment: id };
    expect(
      privateTaskCommentRequest.safeParse({ ...base, operation: "add", body: "hello", author_id: id }).success,
    ).toBe(false);
    expect(privateTaskCommentRequest.safeParse({ ...base, operation: "edit", body: "hello" }).success).toBe(false);
    expect(privateTaskCommentRequest.safeParse({ ...base, operation: "add", body: "hello" }).success).toBe(true);
  });
  it("rejects unexpected backend record fields", () => {
    const time = "2026-12-22T11:00:00+00:00";
    expect(
      privateTaskCommentRows.safeParse({
        editable: false,
        rows: [{ id, body: "Hello", created_at: time, updated_at: time, author_id: id }],
      }).success,
    ).toBe(false);
    expect(
      privateTaskCommentRows.safeParse({
        editable: false,
        rows: [{ id, body: "Hello", created_at: time, updated_at: time }],
      }).success,
    ).toBe(true);
  });
});
