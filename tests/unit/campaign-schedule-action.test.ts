import { beforeEach, expect, it, vi } from "vitest";
import { changeCampaignSchedule } from "@/features/marketing/campaign-schedule-action";

const m = vi.hoisted(() => ({
  permission: vi.fn(),
  from: vi.fn(),
  update: vi.fn(),
  eq: vi.fn(),
  is: vi.fn(),
  select: vi.fn(),
  maybeSingle: vi.fn(),
  revalidate: vi.fn(),
}));
vi.mock("@/lib/auth/workspace", () => ({ requirePermission: m.permission }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ from: m.from }) }));
vi.mock("next/cache", () => ({ revalidatePath: m.revalidate }));
const org = "60000000-0000-4000-8000-000000000011";
const campaign = "60000000-0000-4000-8000-000000000012";
const input = {
  campaign,
  previous: { starts_on: null, ends_on: "2026-12-31" },
  next: { starts_on: "2026-12-28", ends_on: "2026-12-30" },
};
beforeEach(() => {
  vi.resetAllMocks();
  m.permission.mockResolvedValue({ organization: { id: org } });
  const chain = { update: m.update, eq: m.eq, is: m.is, select: m.select, maybeSingle: m.maybeSingle };
  for (const method of [m.from, m.update, m.eq, m.is, m.select]) method.mockReturnValue(chain);
  m.maybeSingle.mockResolvedValue({ data: { id: campaign }, error: null });
});
it("saves exact optional dates and refreshes the campaign view", async () => {
  expect(await changeCampaignSchedule(input)).toBe("saved");
  expect(m.permission).toHaveBeenCalledWith("marketing.manage", { write: true });
  expect(m.from).toHaveBeenCalledWith("campaigns");
  expect(m.update).toHaveBeenCalledWith(input.next);
  expect(m.is).toHaveBeenCalledWith("starts_on", null);
  expect(m.eq).toHaveBeenCalledWith("ends_on", "2026-12-31");
  expect(m.revalidate).toHaveBeenCalledWith("/[locale]/app/marketing", "page");
});
it("reports a changed schedule or save failure without claiming success", async () => {
  m.maybeSingle.mockResolvedValueOnce({ data: null, error: null });
  expect(await changeCampaignSchedule(input)).toBe("conflict");
  m.maybeSingle.mockResolvedValueOnce({ data: null, error: { message: "Save unavailable" } });
  expect(await changeCampaignSchedule(input)).toBe("failed");
  expect(m.revalidate).not.toHaveBeenCalled();
});
