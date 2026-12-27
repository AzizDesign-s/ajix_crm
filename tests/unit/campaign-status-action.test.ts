import { beforeEach, expect, it, vi } from "vitest";
import { changeCampaignStatus } from "@/features/marketing/campaign-status-action";

const m = vi.hoisted(() => ({
  permission: vi.fn(),
  from: vi.fn(),
  update: vi.fn(),
  eq: vi.fn(),
  select: vi.fn(),
  maybeSingle: vi.fn(),
  revalidate: vi.fn(),
}));
vi.mock("@/lib/auth/workspace", () => ({ requirePermission: m.permission }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ from: m.from }) }));
vi.mock("next/cache", () => ({ revalidatePath: m.revalidate }));

const org = "60000000-0000-4000-8000-000000000011";
const campaign = "60000000-0000-4000-8000-000000000012";
const input = { campaign, previous: "active", next: "paused" };
beforeEach(() => {
  vi.resetAllMocks();
  m.permission.mockResolvedValue({ organization: { id: org } });
  const chain = { update: m.update, eq: m.eq, select: m.select, maybeSingle: m.maybeSingle };
  for (const method of [m.from, m.update, m.eq, m.select]) method.mockReturnValue(chain);
  m.maybeSingle.mockResolvedValue({ data: { id: campaign }, error: null });
});

it("saves the selected campaign's CRM status and refreshes the workspace page", async () => {
  expect(await changeCampaignStatus(input)).toBe("saved");
  expect(m.permission).toHaveBeenCalledWith("marketing.manage", { write: true });
  expect(m.from).toHaveBeenCalledWith("campaigns");
  expect(m.update).toHaveBeenCalledWith({ status: "paused" });
  expect(m.eq.mock.calls).toEqual([
    ["organization_id", org],
    ["id", campaign],
    ["status", "active"],
  ]);
  expect(m.revalidate).toHaveBeenCalledWith("/[locale]/app/marketing", "page");
});
it("reports stale state or failed saves truthfully and does not refresh as saved", async () => {
  m.maybeSingle.mockResolvedValueOnce({ data: null, error: null });
  expect(await changeCampaignStatus(input)).toBe("conflict");
  m.maybeSingle.mockResolvedValueOnce({ data: null, error: { message: "Save unavailable" } });
  expect(await changeCampaignStatus(input)).toBe("failed");
  expect(m.revalidate).not.toHaveBeenCalled();
});
