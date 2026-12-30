import { describe, expect, it, vi } from "vitest";
import type { createClient } from "@/lib/supabase/server";

vi.mock("server-only", () => ({}));
vi.mock("@/features/crm/lookups", () => ({ memberNameMap: async () => new Map([["other", "Sara"]]) }));
vi.mock("@/lib/auth/workspace", () => ({
  getWorkspace: async () => ({ userId: "me", organization: { id: "another" } }),
}));
vi.mock("next-intl/server", () => ({ getTranslations: async () => () => "Changed or unavailable; reload" }));
vi.mock("@/lib/actions", () => ({
  ActionError: class extends Error {
    constructor(
      message: string,
      public code: string,
    ) {
      super(message);
    }
  },
  unwrap: (r: { data: unknown; error: Error | null }) => {
    if (r.error) throw r.error;
    return r.data;
  },
}));
import { updateWorkspaceRecordVersion } from "@/features/records/workspace-record-revision";
const id = "90b143d8-f82b-4d52-8e99-56ad34511ff8";
const org = "0c0baa01-197e-4838-aa61-227beb73df25";
const stamp = "2026-12-22T12:50:59.123456+00:00";
function mocked(result: { data: unknown; error: unknown }) {
  const chain = {
    update: vi.fn().mockReturnThis(),
    eq: vi.fn().mockReturnThis(),
    is: vi.fn().mockReturnThis(),
    select: vi.fn().mockReturnThis(),
    maybeSingle: vi.fn().mockResolvedValue(result),
    single: vi.fn().mockResolvedValue(result),
  };
  const from = vi.fn().mockReturnValue(chain);
  return { client: { from } as unknown as Awaited<ReturnType<typeof createClient>>, from, chain };
}
describe("workspace edit revision", () => {
  it("adds exact timestamp to the tenant/ID update without losing microseconds", async () => {
    for (const table of ["leads", "contacts", "companies", "deals", "products"] as const) {
      const { client, from, chain } = mocked({ data: { id }, error: null });
      await updateWorkspaceRecordVersion(client, table, org, id, { name: "Edited" }, stamp);
      expect(from).toHaveBeenCalledExactlyOnceWith(table);
      expect(chain.eq.mock.calls).toEqual([
        ["id", id],
        ["organization_id", org],
        ["updated_at", stamp],
      ]);
      expect(chain.is).toHaveBeenCalledExactlyOnceWith("deleted_at", null);
      expect(chain.select).toHaveBeenCalledExactlyOnceWith("id");
      expect(chain.maybeSingle).toHaveBeenCalledOnce();
    }
  });
  it("does not reveal stale, deleted or out-of-scope existence on a zero-row result", async () => {
    for (const result of [
      { data: null, error: null },
      { data: null, error: { code: "PGRST116" } },
      { data: null, error: { code: "40001" } },
    ]) {
      const { client } = mocked(result);
      await expect(updateWorkspaceRecordVersion(client, "contacts", org, id, {}, stamp)).rejects.toMatchObject({
        code: "record_changed",
        message: "Changed or unavailable; reload",
      });
    }
  });
  it("preserves legacy unversioned calls but never runs an update for an invalid issued revision", async () => {
    const { client, chain } = mocked({ data: { id }, error: null });
    await expect(updateWorkspaceRecordVersion(client, "leads", org, id, {}, "not-a-revision")).rejects.toMatchObject({
      code: "record_changed",
    });
    expect(chain.maybeSingle).not.toHaveBeenCalled();
    await updateWorkspaceRecordVersion(client, "contacts", org, id, {});
    expect(chain.single).toHaveBeenCalledOnce();
  });
});
