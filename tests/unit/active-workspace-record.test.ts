import { beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({
  workspace: vi.fn(),
  from: vi.fn(),
  select: vi.fn(),
  eq: vi.fn(),
  maybeSingle: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth/workspace", () => ({ getWorkspace: mocks.workspace }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ from: mocks.from }) }));
import { assertActiveWorkspaceRecord } from "@/features/records/active-workspace-record";
const id = "11111111-1111-4111-8111-111111111111",
  org = "22222222-2222-4222-8222-222222222222";
describe("active workspace record mutation", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.workspace.mockResolvedValue({ accessLevel: "write", organization: { id: org } });
    const chain = { select: mocks.select, eq: mocks.eq, maybeSingle: mocks.maybeSingle };
    mocks.from.mockReturnValue(chain);
    mocks.select.mockReturnValue(chain);
    mocks.eq.mockReturnValue(chain);
    mocks.maybeSingle.mockResolvedValue({ data: { id }, error: null });
  });
  it("requires exact active organization as well as record id", async () => {
    expect(await assertActiveWorkspaceRecord("quotations", id)).toMatchObject({ organization: { id: org } });
    expect(mocks.eq.mock.calls).toEqual([
      ["id", id],
      ["organization_id", org],
    ]);
  });
  it("rejects other-workspace or missing records without success", async () => {
    mocks.maybeSingle.mockResolvedValue({ data: null, error: null });
    await expect(assertActiveWorkspaceRecord("deals", id)).rejects.toThrow("Record not found");
  });
  it("does not query for read-only workspaces", async () => {
    mocks.workspace.mockResolvedValue({ accessLevel: "read", organization: { id: org } });
    await expect(assertActiveWorkspaceRecord("leads", id)).rejects.toThrow("read-only");
    expect(mocks.from).not.toHaveBeenCalled();
  });
});
