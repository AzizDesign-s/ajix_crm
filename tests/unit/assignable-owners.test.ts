import { beforeEach, describe, expect, it, vi } from "vitest";

const rpc = vi.fn();
vi.mock("server-only", () => ({}));
vi.mock("next-intl/server", () => ({ getTranslations: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ rpc }) }));

import { assignableOptions } from "@/features/crm/lookups";
import type { RecordScope } from "@/lib/permissions";

const member = (user_id: string, team_id: string | null, status = "active") => ({
  user_id,
  team_id,
  status,
  name: user_id,
  email: "",
  role_name: "",
});
const people = [member("me", "a"), member("mate", "a"), member("other", "b"), member("gone", "a", "suspended")];

async function offered(scope: RecordScope | null, superuser = false, members = people) {
  rpc.mockResolvedValue({ data: members });
  const ctx = {
    organization: { id: "org" },
    userId: "me",
    role: { is_superuser: superuser },
    permissions: scope ? { "leads.update": scope } : {},
  } as unknown as Parameters<typeof assignableOptions>[0];
  return (await assignableOptions(ctx, "leads.update")).map((option) => option.value);
}

describe("people offered as a record owner", () => {
  beforeEach(() => rpc.mockReset());

  it("follows the same scope as the database rule", async () => {
    expect(await offered("own")).toEqual(["me"]);
    expect(await offered("team")).toEqual(["me", "mate"]);
    expect(await offered("all")).toEqual(["me", "mate", "other"]);
    expect(await offered(null, true)).toEqual(["me", "mate", "other"]);
    expect(await offered(null)).toEqual([]);
  });

  it("does not treat people without a team as one team", async () => {
    expect(await offered("team", false, [member("me", null), member("loose", null)])).toEqual(["me"]);
  });
});
