import { describe, expect, it } from "vitest";
import { threadComments } from "@/features/records/collaboration-model";
import { auditChanges, auditReferences } from "@/features/settings/workspace-audit-changes";
import { workspaceAuditQuery } from "@/features/settings/workspace-audit-model";
import { notificationDestination, workspaceNotificationCategory } from "@/features/shell/workspace-notification-model";

const id = (n: number) => `9a260000-0092-4000-8000-00000000000${n}`;
const member = { role: { is_superuser: false }, fieldPermissions: [] } as unknown as Parameters<typeof auditChanges>[0];

describe("comment threads", () => {
  const row = (n: number, at: string) => ({ id: id(n), created_at: at });
  const item = (n: number, parent: number) => ({ id: id(n), parent: id(parent), mentions: [], versions: 0 });
  it("puts replies under their comment, oldest first", () => {
    const rows = [row(4, "4"), row(3, "3"), row(2, "2"), row(1, "1")];
    const result = threadComments(rows, [item(4, 1), item(2, 1)]);
    expect(result.map((r) => [r.row.id, r.reply])).toEqual([
      [id(3), false],
      [id(1), false],
      [id(2), true],
      [id(4), true],
    ]);
  });
  it("still shows a reply whose comment is not loaded, and works without thread data", () => {
    expect(threadComments([row(2, "2")], [item(2, 1)])).toEqual([{ row: row(2, "2"), reply: false }]);
    expect(threadComments([row(1, "1")], null)).toHaveLength(1);
  });
});

describe("audit before and after", () => {
  const event = (changes: unknown) => ({ entity_type: "leads", changes });
  it("shows safe values and names, and only names the field for contact details, text and unknown IDs", () => {
    const names = new Map([[id(1), "Sara"]]);
    const changes = {
      score: { from: 1, to: 2 },
      owner_id: { from: null, to: id(1) },
      status_id: { from: id(2), to: id(3) },
      email: { from: "a@example.test", to: "b@example.test" },
      notes: { from: null, to: "private" },
    };
    const result = auditChanges(member, event(changes), names);
    expect(result).toEqual([
      { field: "score", from: "1", to: "2", hidden: false },
      { field: "owner_id", from: null, to: "Sara", hidden: false },
      { field: "status_id", from: null, to: null, hidden: true },
      { field: "email", from: null, to: null, hidden: true },
      { field: "notes", from: null, to: null, hidden: true },
    ]);
    expect([...auditReferences([event(changes)]).keys()]).toEqual(["lead_statuses"]);
  });
  it("respects fields hidden from the reader's role and ignores events without before/after", () => {
    const limited = {
      ...member,
      fieldPermissions: [{ entity: "lead", field: "score", access: "hidden" }],
    } as typeof member;
    expect(auditChanges(limited, event({ score: { from: 1, to: 2 } }), new Map())[0]).toMatchObject({
      hidden: true,
      to: null,
    });
    for (const changes of [null, [], "x", { operation: "archive" }])
      expect(auditChanges(member, event(changes), new Map())).toEqual([]);
  });
  it("accepts only known areas and events", () => {
    expect(workspaceAuditQuery({ area: "leads", event: "removed" })).toMatchObject({
      invalid: false,
      area: "leads",
      event: "removed",
      filtered: true,
    });
    for (const bad of [{ area: "x" }, { event: "toString" }, { area: ["leads", "deals"] }])
      expect(workspaceAuditQuery(bad).invalid).toBe(true);
  });
});

it("opens mention and security notifications only where the reader has access", () => {
  const ctx = (permissions: Record<string, string>) =>
    ({
      permissions,
      role: { is_superuser: false },
      modules: ["contacts"],
      accessLevel: "write",
    }) as unknown as Parameters<typeof notificationDestination>[1];
  const link = "/app/contacts/" + id(1);
  expect(notificationDestination(link, ctx({ "contacts.read": "own" }))).toMatchObject({
    table: "contacts",
    id: id(1),
  });
  expect(notificationDestination(link, ctx({}))).toBeNull();
  expect(notificationDestination("/app/security", ctx({}))).toEqual({ href: "/app/security" });
  expect(workspaceNotificationCategory("mention.reply")).toBe("mentions");
  expect(workspaceNotificationCategory("security.new_device")).toBe("security");
});
