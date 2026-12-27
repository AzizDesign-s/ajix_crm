import { beforeEach, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({ resolve: vi.fn(), rpc: vi.fn() }));
vi.mock("@/lib/auth/workspace", () => ({ resolveWorkspace: m.resolve }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ rpc: m.rpc }) }));
import { GET } from "@/app/api/reports/[key]/route";

const source = "10000000-0000-4000-8000-000000000001";
const ctx = (field: string, access: "hidden" | "read") => ({
  accessLevel: "write",
  organization: { id: "workspace" },
  role: { is_superuser: false },
  permissions: { "reports.read": "own", "reports.export": "own" },
  modules: ["reports"],
  fieldPermissions: [{ entity: "lead", field, access }],
});
const get = (key: string, filtered = false) =>
  GET(new Request("https://crm.example.test/api/reports/" + key + (filtered ? "?source=" + source : "")), {
    params: Promise.resolve({ key }),
  });
beforeEach(() => {
  vi.clearAllMocks();
  m.rpc.mockResolvedValue({ data: { rows: [{ label: "Synthetic permitted report", count: 1 }] }, error: null });
});
it.each(["source_id", "source"])("denies hidden %s source CSV grouping/filter before querying", async (field) => {
  m.resolve.mockResolvedValue({ ok: true, ctx: ctx(field, "hidden") });
  for (const [key, filtered] of [
    ["lead_sources", false],
    ["leads_by_status", true],
    ["conversion", true],
  ] as const)
    expect((await get(key, filtered)).status).toBe(403);
  expect(m.rpc).not.toHaveBeenCalled();
  expect((await get("conversion")).status).toBe(200);
  expect(m.rpc).toHaveBeenCalledWith("log_data_export", expect.objectContaining({ p_entity: "report", p_rows: 1 }));
  expect((await get("activities", true)).status).toBe(200);
});
it("still exports a current read-visible source group and exact filtered conversion", async () => {
  m.resolve.mockResolvedValue({ ok: true, ctx: ctx("source_id", "read") });
  const report = await get("lead_sources");
  expect(report.status).toBe(200);
  expect(await report.text()).toContain("Synthetic permitted report");
  expect((await get("conversion", true)).status).toBe(200);
  expect(m.rpc).toHaveBeenCalledWith(
    "crm_report",
    expect.objectContaining({ p_report: "conversion", p_filters: { source_id: source } }),
  );
});
