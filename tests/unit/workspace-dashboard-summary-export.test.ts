import { beforeEach, expect, it, vi } from "vitest";
const m = vi.hoisted(() => ({ resolve: vi.fn(), rpc: vi.fn() }));
vi.mock("@/lib/auth/workspace", () => ({ resolveWorkspace: m.resolve }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ rpc: m.rpc }) }));
import { GET } from "@/app/api/reports/dashboard-summary/route";
import type { WorkspaceContext } from "@/lib/permissions";
const context = (extra: Partial<WorkspaceContext> = {}) =>
  ({
    accessLevel: "write",
    organization: { id: "fixture" },
    role: { is_superuser: false },
    permissions: {
      "dashboard.read": "all",
      "reports.read": "all",
      "reports.export": "all",
      "leads.read": "own",
      "deals.read": "own",
    },
    modules: ["dashboard", "reports", "leads", "deals"],
    fieldPermissions: [],
    ...extra,
  }) as unknown as WorkspaceContext;
const request = () => new Request("https://crm.example.test/api/reports/dashboard-summary?range=30");
beforeEach(() => {
  vi.clearAllMocks();
  m.rpc.mockImplementation(async (name) =>
    name === "crm_dashboard"
      ? {
          data: {
            leads: { total: 0, new: 2, qualified: 1, converted_in_period: null },
            deals: { active: 3, won: 4, lost: 5, won_value: 999 },
            quotations: { pending_approval: 15 },
            recent: [{ label: "Private marker" }],
          },
          error: null,
        }
      : { data: null, error: null },
  );
});
it("exports only valid authorized counts and audits the exact selected range", async () => {
  m.resolve.mockResolvedValue({ ok: true, ctx: context() });
  const response = await GET(request()),
    csv = await response.text();
  expect(response.status).toBe(200);
  expect(csv).toContain("leads.total,0,current_snapshot");
  expect(csv).toContain("deals.won,4,selected_period");
  expect(csv).not.toContain("won_value");
  expect(csv).not.toContain("Private marker");
  expect(csv).not.toContain("quotations.pending_approval");
  expect(csv).not.toContain("converted_in_period");
  expect(m.rpc).toHaveBeenCalledWith(
    "log_data_export",
    expect.objectContaining({ p_entity: "report", p_rows: 6, p_filters: expect.objectContaining({ days: 30 }) }),
  );
});
it("omits dependent counts when the associated field is hidden", async () => {
  m.resolve.mockResolvedValue({
    ok: true,
    ctx: context({ fieldPermissions: [{ entity: "deal", field: "status", access: "hidden" }] }),
  });
  const response = await GET(request()),
    csv = await response.text();
  expect(csv).toContain("leads.total");
  expect(csv).not.toContain("deals.");
});
it("requires report export authorization before reading any records", async () => {
  m.resolve.mockResolvedValue({
    ok: true,
    ctx: context({ permissions: { "dashboard.read": "all", "reports.read": "all" } }),
  });
  expect((await GET(request())).status).toBe(403);
  expect(m.rpc).not.toHaveBeenCalled();
});
