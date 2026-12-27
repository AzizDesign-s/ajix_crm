import { beforeEach, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({ resolve: vi.fn(), rpc: vi.fn() }));
vi.mock("@/lib/auth/workspace", () => ({ resolveWorkspace: m.resolve }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ rpc: m.rpc }) }));
import { GET } from "@/app/api/reports/[key]/route";

const ctx = (field: string, access: "hidden" | "read") => ({
  accessLevel: "write",
  organization: { id: "workspace" },
  role: { is_superuser: false },
  permissions: { "reports.read": "own", "reports.export": "own" },
  modules: ["reports"],
  fieldPermissions: [{ entity: "deal", field, access }],
});
const get = (key: string) =>
  GET(new Request("https://crm.example.test/api/reports/" + key), { params: Promise.resolve({ key }) });
beforeEach(() => {
  vi.clearAllMocks();
  m.rpc.mockResolvedValue({ data: { rows: [{ label: "2032-01", value: 12345.67, count: 1 }] }, error: null });
});
it.each(["expected_close_date", "currency", "status", "value", "probability"])(
  "does not export hidden %s forecast fields",
  async (field) => {
    m.resolve.mockResolvedValue({ ok: true, ctx: ctx(field, "hidden") });
    expect((await get("forecast")).status).toBe(403);
    expect(m.rpc).not.toHaveBeenCalled();
    expect((await get("activities")).status).toBe(200);
    expect(m.rpc).toHaveBeenCalledWith("log_data_export", expect.objectContaining({ p_entity: "report" }));
  },
);
it("still exports authorized view-only dates and amounts using existing audit", async () => {
  m.resolve.mockResolvedValue({ ok: true, ctx: ctx("expected_close_date", "read") });
  const res = await get("forecast");
  expect(res.status).toBe(200);
  expect(await res.text()).toContain("2032-01");
  expect(m.rpc).toHaveBeenCalledWith("crm_report", expect.objectContaining({ p_report: "forecast" }));
  expect(m.rpc).toHaveBeenCalledWith("log_data_export", expect.objectContaining({ p_entity: "report", p_rows: 1 }));
});
