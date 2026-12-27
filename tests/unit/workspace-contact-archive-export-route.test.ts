import { beforeEach, expect, it, vi } from "vitest";

const stubs = vi.hoisted(() => ({
  from: vi.fn(),
  rpc: vi.fn(),
  resolve: vi.fn(),
}));
vi.mock("@/lib/auth/workspace", () => ({ resolveWorkspace: stubs.resolve }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ from: stubs.from, rpc: stubs.rpc }) }));
vi.mock("@/lib/logger", () => ({ logger: { info: vi.fn(), error: vi.fn() } }));
vi.mock("@/lib/security/rate-limit", () => ({ rateLimit: vi.fn(async () => true) }));
vi.mock("@/features/crm/lookups", () => ({
  getLeadSources: vi.fn(),
  getLeadStatuses: vi.fn(),
  getPipelines: vi.fn(),
  localizedName: vi.fn(),
  memberNameMap: vi.fn(async () => new Map()),
}));

import { GET, POST } from "@/app/api/export/[entity]/route";

const active = "10000000-0000-4000-8000-000000000001";
const deleted = "10000000-0000-4000-8000-000000000002";
const foreign = "10000000-0000-4000-8000-000000000003";
const archived = "10000000-0000-4000-8000-000000000004";
const rows = [
  { id: archived, first_name: "Archived contact", archived_at: "2026-12-21", organization_id: "own", deleted_at: null },
  { id: active, first_name: "Authorized contact", archived_at: null, organization_id: "own", deleted_at: null },
  { id: deleted, first_name: "Removed contact", archived_at: null, organization_id: "own", deleted_at: "2026-12-21" },
  { id: foreign, first_name: "Foreign contact", archived_at: null, organization_id: "foreign", deleted_at: null },
];
const url = "https://crm.example.test/api/export/contacts";
const props = { params: Promise.resolve({ entity: "contacts" }) };

beforeEach(() => {
  vi.clearAllMocks();
  stubs.resolve.mockResolvedValue({
    ok: true,
    ctx: {
      accessLevel: "write",
      organization: { id: "own" },
      userId: "actor",
      role: { is_superuser: false },
      permissions: { "contacts.read": "all", "contacts.export": "all" },
      modules: ["contacts"],
      fieldPermissions: [],
    },
  });
  stubs.rpc.mockResolvedValue({ error: null });
  stubs.from.mockImplementation((table: string) => {
    expect(table).toBe("contacts");
    let list = [...rows],
      head = false;
    return {
      select(_columns: string, opts?: { head?: boolean }) {
        head = opts?.head ?? false;
        return this;
      },
      eq(field: string, value: unknown) {
        list = list.filter((row) => row[field as keyof typeof row] === value);
        return this;
      },
      is(field: string, value: null) {
        return this.eq(field, value);
      },
      in(field: string, values: string[]) {
        list = list.filter((row) => values.includes(String(row[field as keyof typeof row])));
        return this;
      },
      order() {
        return this;
      },
      async range(from: number, to: number) {
        return { count: list.length, data: head ? null : list.slice(from, to + 1), error: null };
      },
    };
  });
});
const select = (ids: string[]) =>
  new Request(url, {
    method: "POST",
    headers: { origin: new URL(url).origin, "content-type": "application/json" },
    body: JSON.stringify({ ids, filters: "" }),
  });
it("exports live contacts from the authorized workspace only", async () => {
  const res = await GET(new Request(url), props);
  expect(res.status).toBe(200);
  const body = await res.text();
  expect(body).toContain("Authorized contact");
  expect(body).not.toContain("Removed contact");
  expect(body).not.toContain("Foreign contact");
  expect(body).not.toContain("Archived contact");
  expect(stubs.rpc).toHaveBeenCalledWith("log_data_export", expect.objectContaining({ p_rows: 1 }));
});
it("does not return a partial file when a previously selected contact was deleted", async () => {
  expect((await POST(select([active, deleted]), props)).status).toBe(409);
  expect((await POST(select([active, archived]), props)).status).toBe(409);
  expect(stubs.rpc).not.toHaveBeenCalled();
  const result = await POST(select([active]), props);
  expect(result.status).toBe(200);
  expect(await result.text()).toContain("Authorized contact");
});
