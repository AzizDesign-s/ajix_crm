import { beforeEach, expect, it, vi } from "vitest";
import { parseVisibleLeadExport, visibleLeadExportPlan } from "@/lib/visible-lead-export";
import { parseMatchingExport, parseSelectedExport } from "@/lib/selected-workspace-export";
import { POST } from "@/app/api/export/[entity]/route";

const f = vi.hoisted(() => ({
  read: true,
  export: true,
  auditOk: true,
  scopes: [] as unknown[][],
  selects: [] as string[],
  audit: vi.fn(),
  ctx: {
    organization: { id: "org-safe" },
    userId: "user-safe",
    role: { is_superuser: false },
    fieldPermissions: [] as { entity: string; field: string; access: string }[],
  },
}));
vi.mock("@/lib/auth/workspace", () => ({ resolveWorkspace: async () => ({ ok: true, ctx: f.ctx }) }));
vi.mock("@/lib/permissions", () => ({
  can: (_ctx: unknown, permission: string) => (permission.endsWith(".export") ? f.export : f.read),
}));
vi.mock("@/lib/security/rate-limit", () => ({ rateLimit: async () => true }));
vi.mock("@/lib/logger", () => ({ logger: { info: vi.fn(), error: vi.fn() } }));
vi.mock("@/features/crm/lookups", () => ({
  getLeadStatuses: async () => [{ id: "stage-private", name: "Open", name_ar: "مفتوح" }],
  getLeadSources: async () => [],
  getPipelines: async () => [],
  localizedName: (entry: { name: string; name_ar: string }, locale: string) =>
    locale === "ar" ? entry.name_ar : entry.name,
  memberNameMap: async () => new Map([["owner-private", "Assigned person"]]),
}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    rpc: async (name: string, args: unknown) => {
      f.audit(name, args);
      return { error: f.auditOk ? null : { code: "failed" } };
    },
    from: (entity: string) => ({
      select: (projection: string, opts?: { head?: boolean }) => {
        f.selects.push(projection);
        const chain = {
          eq: (...args: unknown[]) => {
            f.scopes.push([entity, ...args]);
            return chain;
          },
          is: () => chain,
          not: () => chain,
          or: () => chain,
          order: () => chain,
          range: async () => ({
            count: 1,
            error: null,
            data: opts?.head
              ? []
              : [
                  {
                    id: "row-private",
                    full_name: "=2+2",
                    status_id: "stage-private",
                    owner_id: "owner-private",
                    unrequested: "hidden-record-value",
                  },
                ],
          }),
        };
        return chain;
      },
    }),
  }),
}));
const payload = {
  expectedCount: 1,
  filters: "view=active&priority=high",
  visibleColumns: ["status_name", "full_name", "owner_name"],
  locale: "en",
};
function post(input: unknown, entity = "leads") {
  const request = new Request("http://localhost:3000/api/export/" + entity, {
    method: "POST",
    headers: { origin: "http://localhost:3000", "content-type": "application/json" },
    body: JSON.stringify(input),
  });
  return POST(request, { params: Promise.resolve({ entity }) });
}
beforeEach(() => {
  f.read = true;
  f.export = true;
  f.auditOk = true;
  f.ctx.fieldPermissions = [];
  f.audit.mockClear();
  f.selects = [];
  f.scopes = [];
});

it("rejects forged/duplicate aliases, tenant-irrelevant mode and hidden dependencies without accepting another CSV mode", async () => {
  const valid = parseVisibleLeadExport(payload);
  expect(valid?.visibleColumns).toEqual(payload.visibleColumns);
  expect(parseVisibleLeadExport({ ...payload, visibleColumns: ["email_raw"] })).toBeNull();
  expect(parseVisibleLeadExport({ ...payload, visibleColumns: ["full_name", "full_name"] })).toBeNull();
  expect(parseMatchingExport(payload)).toBeNull();
  expect(parseSelectedExport(payload)).toBeNull();
  expect(visibleLeadExportPlan(["contact"], new Set(["phone"]), "en")).toBeNull();
  expect(visibleLeadExportPlan(["full_name"], new Set(["first_name"]), "en")).toBeNull();
  expect((await post(payload, "contacts")).status).toBe(400);
  expect(f.selects).toEqual([]);
});

it("exports only the approved visible headers in order, scopes query by tenant/filter and audits first", async () => {
  const response = await post(payload);
  expect(response.status).toBe(200);
  const csv = await response.text();
  expect(csv).toContain("Status,Name,Owner");
  expect(csv).toContain("Open,'=2+2,Assigned person");
  for (const value of ["row-private", "stage-private", "owner-private", "hidden-record-value"])
    expect(csv).not.toContain(value);
  expect(f.selects).toEqual(["id,status_id,full_name,owner_id", "id,status_id,full_name,owner_id"]);
  expect(f.scopes).toContainEqual(["leads", "organization_id", "org-safe"]);
  expect(f.scopes).toContainEqual(["leads", "priority", "high"]);
  expect(f.audit).toHaveBeenCalledWith(
    "log_data_export",
    expect.objectContaining({
      p_org: "org-safe",
      p_rows: 1,
      p_filters: expect.objectContaining({ selection: "visible_columns", columns: payload.visibleColumns }),
    }),
  );
});

it("refuses no-export/hidden/count-changed/unaudited responses before any CSV", async () => {
  f.export = false;
  expect((await post(payload)).status).toBe(403);
  f.export = true;
  f.ctx.fieldPermissions = [{ entity: "lead", field: "owner_id", access: "hidden" }];
  expect((await post(payload)).status).toBe(403);
  f.ctx.fieldPermissions = [];
  expect((await post({ ...payload, expectedCount: 2 })).status).toBe(409);
  expect(f.audit).not.toHaveBeenCalled();
  f.auditOk = false;
  const denied = await post(payload);
  expect(denied.status).toBe(500);
  expect(denied.headers.get("content-type")).not.toContain("text/csv");
});
