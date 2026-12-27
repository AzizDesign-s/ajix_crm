import { beforeEach, expect, it, vi } from "vitest";
import { saveProfileCustomText } from "@/features/crm/profile-custom-text-action";

const stubs = vi.hoisted(() => ({
  workspace: vi.fn(),
  canWrite: vi.fn(),
  module: vi.fn(),
  rpc: vi.fn(),
  revalidate: vi.fn(),
}));
vi.mock("next/cache", () => ({ revalidatePath: stubs.revalidate }));
vi.mock("@/lib/auth/workspace", () => ({ getWorkspace: stubs.workspace }));
vi.mock("@/lib/permissions", () => ({ canWrite: stubs.canWrite, hasModule: stubs.module }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ rpc: stubs.rpc }) }));

const id = "c29f9bc9-ece7-403b-8b09-72bd7415f661";
const revision = "2026-12-21T01:03:34.123456+00:00";
function form() {
  const data = new FormData();
  data.set("value", "false");
  data.set("tenant", "other");
  data.set("p_kind", "multiselect");
  data.set("p_revision", "tampered");
  data.set("p_previous", "forged");
  return data;
}
beforeEach(() => {
  vi.resetAllMocks();
  stubs.workspace.mockResolvedValue({ organization: { id: "own" } });
  stubs.canWrite.mockReturnValue(true);
  stubs.module.mockReturnValue(true);
});
it("uses only the bound scalar type, current workspace, and exact loaded version", async () => {
  stubs.rpc.mockResolvedValue({ data: "saved", error: null });
  expect(await saveProfileCustomText("contact", id, "active_customer", "boolean", revision, "true", "", form())).toBe(
    "saved",
  );
  expect(stubs.rpc).toHaveBeenCalledWith("update_workspace_profile_custom_scalar", {
    p_org: "own",
    p_entity: "contact",
    p_id: id,
    p_key: "active_customer",
    p_kind: "boolean",
    p_revision: revision,
    p_previous: "true",
    p_value: "false",
  });
  expect(stubs.revalidate).toHaveBeenCalledOnce();
});
it("fails closed without write permission and preserves conflicts without refresh", async () => {
  stubs.canWrite.mockReturnValueOnce(false);
  const submit = () => saveProfileCustomText("company", id, "active_customer", "boolean", revision, "true", "", form());
  expect(await submit()).toBe("failed");
  expect(stubs.rpc).not.toHaveBeenCalled();
  stubs.rpc.mockResolvedValue({ data: null, error: { code: "40001" } });
  expect(await submit()).toBe("conflict");
  expect(stubs.revalidate).not.toHaveBeenCalled();
});
