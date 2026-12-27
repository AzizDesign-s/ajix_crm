import { beforeEach, describe, expect, it, vi } from "vitest";
const fixture = vi.hoisted(() => ({
  summary: vi.fn(),
  rpc: vi.fn(),
  set: vi.fn(),
  deleteCookie: vi.fn(),
  signOut: vi.fn(),
  getSession: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({ cookies: async () => ({ set: fixture.set, delete: fixture.deleteCookie }) }));
vi.mock("next-intl/server", () => ({ getTranslations: async () => () => "This workspace is currently unavailable." }));
vi.mock("@/lib/auth/session", () => ({ getAccessSummary: fixture.summary }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({ rpc: fixture.rpc, auth: { signOut: fixture.signOut, getSession: fixture.getSession } }),
}));
vi.mock("@/lib/actions", () => ({}));
vi.mock("@/lib/auth/redirect", () => ({}));

import { setActiveOrganization, signOut } from "@/features/shell/actions";

const target = "11111111-1111-4111-8111-111111111111";
const differentTenant = "22222222-2222-4222-8222-222222222222";
describe("changing active organization", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    fixture.summary.mockResolvedValue({
      organizations: [{ id: target, membership_status: "active", access_level: "write" }],
    });
    fixture.rpc.mockResolvedValue({ data: { organization: { id: target }, access_level: "write" }, error: null });
  });

  it("keeps the previous organization for invalid, foreign and unavailable choices", async () => {
    expect(await setActiveOrganization("invalid")).toMatchObject({ ok: false, code: "workspace_unavailable" });
    expect(await setActiveOrganization(differentTenant)).toMatchObject({ ok: false });
    fixture.summary.mockResolvedValue({
      organizations: [{ id: target, membership_status: "active", access_level: "none" }],
    });
    expect(await setActiveOrganization(target)).toMatchObject({ ok: false });
    fixture.summary.mockResolvedValue({
      organizations: [{ id: target, membership_status: "invited", access_level: "write" }],
    });
    expect(await setActiveOrganization(target)).toMatchObject({ ok: false });
    expect(fixture.rpc).not.toHaveBeenCalled();
    expect(fixture.set).not.toHaveBeenCalled();
  });

  it("does not change the cookie when the authoritative context changes or returns another organization", async () => {
    fixture.rpc.mockResolvedValueOnce({ data: { access_level: "none" }, error: null });
    expect(await setActiveOrganization(target)).toMatchObject({ ok: false });
    fixture.rpc.mockResolvedValueOnce({
      data: { organization: { id: differentTenant }, access_level: "read" },
      error: null,
    });
    expect(await setActiveOrganization(target)).toMatchObject({ ok: false });
    expect(fixture.set).not.toHaveBeenCalled();
  });

  it.each(["read", "write"])("only changes the cookie after confirming %s access", async (level) => {
    fixture.rpc.mockResolvedValue({ data: { organization: { id: target }, access_level: level }, error: null });
    expect(await setActiveOrganization(target)).toMatchObject({ ok: true });
    expect(fixture.rpc).toHaveBeenCalledWith("get_workspace_context", { p_org: target });
    expect(fixture.set).toHaveBeenCalledWith(expect.any(String), target, expect.objectContaining({ httpOnly: true }));
  });
});

describe("local shell sign out", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    fixture.signOut.mockResolvedValue({ error: null });
    fixture.getSession.mockResolvedValue({ data: { session: null }, error: null });
  });
  it("always uses local scope despite extra caller arguments, clearing only the organization cookie on confirmed success", async () => {
    const caller = signOut as unknown as (scope: string) => Promise<unknown>;
    expect(await caller("global")).toMatchObject({ ok: true });
    expect(fixture.signOut).toHaveBeenCalledExactlyOnceWith({ scope: "local" });
    expect(fixture.deleteCookie).toHaveBeenCalledExactlyOnceWith(expect.any(String));
  });
  it("does not claim success or clear preference when the provider rejects or session remains", async () => {
    fixture.signOut.mockResolvedValueOnce({ error: new Error("failed") });
    expect(await signOut()).toMatchObject({ ok: false });
    fixture.getSession.mockResolvedValueOnce({ data: { session: {} }, error: null });
    expect(await signOut()).toMatchObject({ ok: false });
    expect(fixture.deleteCookie).not.toHaveBeenCalled();
  });
});
