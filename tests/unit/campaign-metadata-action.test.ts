import { beforeEach, expect, it, vi } from "vitest";
import { changeCampaignMetadata } from "@/features/marketing/campaign-metadata-action";
const mock = vi.hoisted(() => ({
  permission: vi.fn(),
  from: vi.fn(),
  update: vi.fn(),
  eq: vi.fn(),
  select: vi.fn(),
  maybeSingle: vi.fn(),
  revalidate: vi.fn(),
}));
vi.mock("@/lib/auth/workspace", () => ({ requirePermission: mock.permission }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ from: mock.from }) }));
vi.mock("next/cache", () => ({ revalidatePath: mock.revalidate }));
const org = "10000000-0000-4000-8000-000000000001",
  campaign = "10000000-0000-4000-8000-000000000002",
  revision = "2026-12-26T11:00:00+00:00";
const ctx = {
  organization: { id: org },
  role: { is_superuser: false },
  accessLevel: "write",
  modules: ["marketing"],
  permissions: { "marketing.manage": "all" },
  fieldPermissions: [],
};
const input = {
  campaign,
  revision,
  name: "Fictional campaign",
  channel: "website",
  utm_campaign: "QA_c",
  budget: "123.45",
  currency: "AED",
};
beforeEach(() => {
  vi.resetAllMocks();
  mock.permission.mockResolvedValue(ctx);
  const chain = { update: mock.update, eq: mock.eq, select: mock.select, maybeSingle: mock.maybeSingle };
  for (const method of [mock.from, mock.update, mock.eq, mock.select]) method.mockReturnValue(chain);
  mock.maybeSingle.mockResolvedValue({ data: { id: campaign }, error: null });
});
it("updates only planned metadata, exact organization and revision, never actual spend or owner", async () => {
  expect(await changeCampaignMetadata(input)).toBe("saved");
  expect(mock.update).toHaveBeenCalledWith({
    name: input.name,
    channel: "website",
    utm_campaign: "QA_c",
    budget: "123.45",
    currency: "AED",
  });
  expect(mock.eq.mock.calls).toEqual([
    ["organization_id", org],
    ["id", campaign],
    ["updated_at", revision],
  ]);
  expect(mock.revalidate).toHaveBeenCalledWith("/[locale]/app/marketing", "page");
});
it("rejects hidden or read-only fields, invalid decimal precision and stale requests", async () => {
  mock.permission.mockResolvedValueOnce({
    ...ctx,
    fieldPermissions: [{ entity: "campaign", field: "budget", access: "hidden" }],
  });
  expect(await changeCampaignMetadata(input)).toBe("failed");
  expect(mock.from).not.toHaveBeenCalled();
  expect(await changeCampaignMetadata({ ...input, budget: "1.234" })).toBe("invalid");
  mock.maybeSingle.mockResolvedValueOnce({ data: null, error: null });
  expect(await changeCampaignMetadata(input)).toBe("conflict");
});
