import { beforeEach, expect, it, vi } from "vitest";
import { recordColumnScope } from "@/components/data-table/record-column-visibility-model";
import { manageNamedAccountView } from "@/components/data-table/workspace-named-account-view-action";

const m = vi.hoisted(() => ({ rpc: vi.fn(), can: vi.fn(), resolve: vi.fn() }));
vi.mock("@/lib/auth/workspace", () => ({ resolveWorkspace: m.resolve }));
vi.mock("@/lib/permissions", () => ({ can: m.can }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ rpc: m.rpc }) }));

const id = "50000000-0000-4000-8000-000000000001";
const ctx = { organization: { id: "test-org" }, userId: "test-user" };
const scope = recordColumnScope("leads", ctx.organization.id, ctx.userId);
beforeEach(() => {
  vi.resetAllMocks();
  m.resolve.mockResolvedValue({ ok: true, ctx });
  m.can.mockReturnValue(true);
  m.rpc.mockResolvedValue({ data: { status: "ok" }, error: null });
});

it("sends only the exact private view reference and expected source name for account rename and duplicate", async () => {
  for (const kind of ["rename", "duplicate"]) {
    expect(await manageNamedAccountView(scope, { kind, id, expectedName: "Original", name: " New  label " })).toEqual({
      status: "ok",
    });
    expect(m.rpc).toHaveBeenLastCalledWith("workspace_named_list_view", {
      p_org: "test-org",
      p_entity: "leads",
      p_operation: kind,
      p_id: id,
      p_name: "New label",
      p_settings: { expectedName: "Original" },
    });
  }
});

it("rejects caller-supplied settings and wrong scope or read permissions and surfaces an actual conflict", async () => {
  const op = { kind: "duplicate", id, expectedName: "Original", name: "New label" };
  expect(await manageNamedAccountView(scope, { ...op, view: JSON.stringify({ filters: { q: "private" } }) })).toEqual({
    status: "unavailable",
  });
  expect(await manageNamedAccountView(recordColumnScope("leads", "another-org", "test-user"), op)).toEqual({
    status: "unavailable",
  });
  expect(await manageNamedAccountView(scope, { ...op, expectedName: " Original " })).toEqual({ status: "unavailable" });
  m.can.mockReturnValue(false);
  expect(await manageNamedAccountView(scope, op)).toEqual({ status: "unavailable" });
  expect(m.rpc).not.toHaveBeenCalled();
  m.can.mockReturnValue(true);
  m.rpc.mockResolvedValueOnce({ data: { status: "conflict" }, error: null });
  expect(await manageNamedAccountView(scope, op)).toEqual({ status: "conflict" });
});
