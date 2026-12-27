import { beforeEach, expect, it, vi } from "vitest";
import { mutateRecordNote } from "@/features/records/record-notes-actions";
import { recordNotesProjection } from "@/features/records/record-notes-model";
const m = vi.hoisted(() => ({ rpc: vi.fn(), workspace: vi.fn(), canWrite: vi.fn(), revalidate: vi.fn() }));
vi.mock("next-intl/server", () => ({ getTranslations: async () => (key: string) => key }));
vi.mock("next/cache", () => ({ revalidatePath: m.revalidate }));
vi.mock("@/lib/auth/workspace", () => ({ getWorkspace: m.workspace }));
vi.mock("@/lib/permissions", () => ({ canWrite: m.canWrite }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ rpc: m.rpc }) }));
const workspaceId = "60000000-0000-4000-8000-000000000021",
  entityId = "60000000-0000-4000-8000-000000000022",
  noteId = "60000000-0000-4000-8000-000000000023",
  foreign = "60000000-0000-4000-8000-000000000024";
const base = { workspaceId, entity: "lead", entityId, noteId },
  revision = "2026-12-23T08:30:00.123456+00:00";
beforeEach(() => {
  vi.resetAllMocks();
  m.workspace.mockResolvedValue({ organization: { id: workspaceId } });
  m.canWrite.mockReturnValue(true);
  m.rpc.mockResolvedValue({ data: { id: noteId }, error: null });
});
it("uses exact own-parent RPC with caller-provided retry id and refreshes only known success", async () => {
  expect(await mutateRecordNote({ ...base, operation: "add", body: " QA note " })).toMatchObject({
    ok: true,
    data: { id: noteId },
  });
  expect(m.rpc).toHaveBeenCalledWith("workspace_record_notes", {
    p_org: workspaceId,
    p_entity: "lead",
    p_record: entityId,
    p_note: noteId,
    p_operation: "add",
    p_body: "QA note",
    p_expected: null,
    p_pinned: null,
  });
  expect(m.revalidate).toHaveBeenCalledExactlyOnceWith(`/[locale]/app/leads/${entityId}`, "page");
});
it("keeps original microsecond revision intact for pin, edit and remove", async () => {
  await mutateRecordNote({ ...base, operation: "pin", expected: revision, pinned: true });
  await mutateRecordNote({ ...base, operation: "edit", expected: revision, body: "QA edited" });
  await mutateRecordNote({ ...base, operation: "remove", expected: revision });
  expect(m.rpc.mock.calls.map(([, a]) => [a.p_operation, a.p_expected, a.p_pinned, a.p_body])).toEqual([
    ["pin", revision, true, null],
    ["edit", revision, null, "QA edited"],
    ["remove", revision, null, null],
  ]);
});
it("denies foreign workspace, forged author field, invalid body and disallowed module before RPC", async () => {
  expect(await mutateRecordNote({ ...base, workspaceId: foreign, operation: "add", body: "QA" })).toMatchObject({
    ok: false,
  });
  expect(await mutateRecordNote({ ...base, operation: "add", body: "QA", owner_id: foreign })).toMatchObject({
    ok: false,
  });
  expect(await mutateRecordNote({ ...base, operation: "add", body: " " })).toMatchObject({ ok: false });
  m.canWrite.mockReturnValue(false);
  expect(await mutateRecordNote({ ...base, operation: "remove", expected: revision })).toMatchObject({ ok: false });
  expect(m.rpc).not.toHaveBeenCalled();
  expect(m.revalidate).not.toHaveBeenCalled();
});
it("reports stale or mismatched proof without claiming success", async () => {
  m.rpc.mockResolvedValueOnce({ data: null, error: { code: "40001" } });
  expect(await mutateRecordNote({ ...base, operation: "edit", expected: revision, body: "QA" })).toEqual({
    ok: false,
    error: "stale",
    code: "conflict",
  });
  m.rpc.mockResolvedValueOnce({ data: { id: foreign }, error: null });
  expect(await mutateRecordNote({ ...base, operation: "remove", expected: revision })).toMatchObject({ ok: false });
  expect(m.revalidate).not.toHaveBeenCalled();
});
it("parses only bounded exact note projection", () => {
  const row = {
    id: noteId,
    body: "QA",
    pinned: false,
    authorId: foreign,
    mine: false,
    createdAt: revision,
    updatedAt: revision,
  };
  expect(recordNotesProjection.safeParse({ editable: true, rows: [row] }).success).toBe(true);
  expect(recordNotesProjection.safeParse({ editable: true, rows: [{ ...row, secret: "raw" }] }).success).toBe(false);
  expect(recordNotesProjection.safeParse({ editable: true, rows: Array.from({ length: 51 }, () => row) }).success).toBe(
    false,
  );
});
