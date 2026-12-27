import { describe, expect, it } from "vitest";
import {
  canShowTaskHistory,
  taskHistorySnapshot,
  taskHistoryLimit,
} from "@/features/activities/workspace-task-history-model";
import type { WorkspaceContext } from "@/lib/permissions";
const ctx = {
  role: { is_superuser: false },
  permissions: { "activities.read": "own" },
  modules: ["activities"],
  fieldPermissions: [],
  accessLevel: "read",
} as unknown as WorkspaceContext;
const id = "11111111-1111-4111-8111-111111111111",
  at = "2026-12-26T06:00:00Z";
const event = { id, at, fields: ["status"], from_status: "open", to_status: "completed" };
describe("task history projection", () => {
  it("requires visible identity, type, timestamp and activity read", () => {
    expect(canShowTaskHistory(ctx)).toBe(true);
    for (const field of ["id", "type", "updated_at"])
      expect(canShowTaskHistory({ ...ctx, fieldPermissions: [{ entity: "activity", field, access: "hidden" }] })).toBe(
        false,
      );
    expect(canShowTaskHistory({ ...ctx, permissions: {} })).toBe(false);
  });
  it("validates typed updates and separates actual creation from updates", () => {
    expect(taskHistorySnapshot({ created_at: at, events: [event] })).toEqual({
      createdAt: at,
      events: [event],
      limited: false,
    });
    expect(taskHistorySnapshot({ created_at: null, events: [{ ...event, fields: ["priority"] }] })).toBeNull();
    expect(taskHistorySnapshot({ created_at: null, events: [{ ...event, from_status: null }] })).toBeNull();
    expect(taskHistorySnapshot({ created_at: null, events: Array(taskHistoryLimit + 1).fill(event) })?.limited).toBe(
      true,
    );
  });
});
