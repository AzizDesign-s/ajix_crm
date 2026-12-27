import { expect, test } from "vitest";
import { workspaceHiddenNoticeFilter } from "@/features/shell/workspace-inbox-display-model";

test("only exact allowlisted optional types are excluded by inbox or bell", () => {
  expect(workspaceHiddenNoticeFilter(["task.overdue", "lead.captured", "task.overdue"])).toBe(
    "(lead.captured,task.overdue)",
  );
  expect(
    workspaceHiddenNoticeFilter([
      "subscription.renewal_reminder",
      "security.login",
      "billing.test",
      "quotation.approved",
      "support.update",
      "task.*",
    ]),
  ).toBeNull();
  expect(workspaceHiddenNoticeFilter(["task.overdue", "security.mfa", "invalid),type.eq.billing"])).toBe(
    "(task.overdue)",
  );
  expect(workspaceHiddenNoticeFilter({ hidden: ["lead.captured"] })).toBeNull();
});
