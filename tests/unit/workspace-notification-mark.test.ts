import { beforeEach, expect, test, vi } from "vitest";
import { markNotificationsRead } from "@/features/shell/actions";

const mocked = vi.hoisted(() => ({
  resolved: vi.fn(),
  from: vi.fn(),
  refresh: vi.fn(),
  calls: [] as unknown[][],
}));
vi.mock("next/cache", () => ({ revalidatePath: mocked.refresh }));
vi.mock("next-intl/server", () => ({ getTranslations: async () => (key: string) => key }));
vi.mock("@/lib/auth/workspace", () => ({ resolveWorkspace: mocked.resolved }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ from: mocked.from }) }));

const selected = "550e8400-e29b-41d4-a716-446655440000";
const own = "workspace-a";
beforeEach(() => {
  vi.clearAllMocks();
  mocked.calls.length = 0;
  mocked.resolved.mockResolvedValue({ ok: true, ctx: { organization: { id: own }, userId: "user-a" } });
  const query = {
    update: (value: unknown) => {
      mocked.calls.push(["update", value]);
      return query;
    },
    eq: (key: string, value: unknown) => {
      mocked.calls.push(["eq", key, value]);
      return query;
    },
    is: (key: string, value: unknown) => {
      mocked.calls.push(["is", key, value]);
      return query;
    },
    in: async (key: string, value: unknown) => {
      mocked.calls.push(["in", key, value]);
      return { error: null };
    },
  };
  mocked.from.mockReturnValue(query);
});
test("mark one updates only the selected unread row for the active workspace and actor", async () => {
  expect(await markNotificationsRead([selected], own)).toMatchObject({ ok: true });
  expect(mocked.from).toHaveBeenCalledWith("notifications");
  expect(mocked.calls).toEqual([
    ["update", { read_at: expect.any(String) }],
    ["eq", "organization_id", own],
    ["eq", "user_id", "user-a"],
    ["is", "read_at", null],
    ["in", "id", [selected]],
  ]);
  expect(mocked.refresh).toHaveBeenCalledWith("/[locale]/app", "layout");
});
test("invalid row IDs and stale workspace views never reach the database", async () => {
  expect(await markNotificationsRead(["not-a-uuid"], own)).toMatchObject({ ok: false });
  expect(await markNotificationsRead([selected], "workspace-b")).toMatchObject({ ok: false });
  expect(await markNotificationsRead(undefined, "workspace-b")).toMatchObject({ ok: false });
  expect(mocked.from).not.toHaveBeenCalled();
});
