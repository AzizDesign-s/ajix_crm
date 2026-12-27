import { describe, expect, it, vi } from "vitest";
import messages from "../../src/messages/en.json";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

vi.mock("next-intl/server", () => ({
  getTranslations: async () => (key: keyof typeof messages.offboardingPreview) => messages.offboardingPreview[key],
}));

const { from, rpc, canWrite, getAccessSummary } = vi.hoisted(() => ({
  from: vi.fn(),
  rpc: vi.fn(),
  canWrite: vi.fn(),
  getAccessSummary: vi.fn(),
}));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ from, rpc }) }));
vi.mock("@/lib/permissions", () => ({
  canWrite,
  can: (_ctx: unknown, permission: string) => ["leads.read", "contacts.read"].includes(permission),
}));
vi.mock("@/features/team/workspace-offboarding-form", () => ({
  WorkspaceOffboardingForm: () => createElement("div", null, "offboarding-form"),
}));
vi.mock("@/lib/auth/session", () => ({ getAccessSummary }));
vi.mock("@/i18n/navigation", () => ({
  Link: ({ href, children }: { href: string; children: React.ReactNode }) => createElement("a", { href }, children),
}));
import { WorkspaceOffboardingPreview } from "@/features/team/workspace-offboarding-preview";

const mid = "58059f8b-ad05-452c-800e-8c9c33530ce2";
const people = [
  { membership_id: mid, user_id: "fixture-user", name: "Fixture Employee", status: "active", manageable: true },
];
type Props = Parameters<typeof WorkspaceOffboardingPreview>[0];
const ctx = { organization: { id: "fixture-tenant" }, modules: ["leads", "contacts", "companies"] } as Props["ctx"];

describe("read-only workspace offboarding preview", () => {
  it("does not query a forged or non-manageable membership", async () => {
    from.mockClear();
    await WorkspaceOffboardingPreview({
      ctx,
      people,
      member: "485c550b-ec56-401e-bd27-97e786135ea6",
      search: "",
      locale: "en",
    });
    await WorkspaceOffboardingPreview({
      ctx,
      people: people.map((p) => ({ ...p, manageable: false })),
      member: mid,
      search: "",
      locale: "en",
    });
    expect(from).not.toHaveBeenCalled();
  });
  it("queries only authorized modules, scoped to the tenant and selected owner", async () => {
    from.mockReset();
    const filter = vi.fn().mockReturnThis();
    from.mockImplementation((entity: string) => ({
      select: vi.fn().mockReturnThis(),
      eq: filter,
      is: async () =>
        entity === "leads" ? { count: 7, error: null } : { count: null, error: { message: "private detail" } },
    }));
    const markup = renderToStaticMarkup(
      await WorkspaceOffboardingPreview({ ctx, people, member: mid, search: "", locale: "en" }),
    );
    expect(from.mock.calls).toEqual([["leads"], ["contacts"]]);
    expect(filter.mock.calls).toEqual([
      ["organization_id", "fixture-tenant"],
      ["owner_id", "fixture-user"],
      ["organization_id", "fixture-tenant"],
      ["owner_id", "fixture-user"],
    ]);
    expect(markup).toContain("Unavailable");
    expect(markup).not.toContain("private detail");
  });
  it("shows authorized blocker counts and hides mutation when unresolved or unavailable", async () => {
    from.mockReset();
    rpc.mockReset();
    canWrite.mockReturnValue(true);
    getAccessSummary.mockResolvedValue({ aal: "aal2" });
    from.mockReturnValue({
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      is: async () => ({ count: 0, error: null }),
      in: async () => ({ data: [], error: null }),
    });
    rpc.mockResolvedValue({
      data: { owner: false, quotations: 2, products: 0, campaigns: null, webForms: 1, metaPages: 0 },
      error: null,
    });
    const adminCtx: Props["ctx"] = {
      ...ctx,
      role: {
        id: "fixture-admin-role",
        key: "org_admin",
        name: "Organization Administrator",
        rank: 100,
        is_superuser: true,
      },
      modules: [],
    };
    const props = { ctx: adminCtx, people, member: mid, search: "", locale: "en" };
    const markup = renderToStaticMarkup(await WorkspaceOffboardingPreview(props));
    expect(rpc).toHaveBeenCalledWith("workspace_offboarding_blockers", { p_org: "fixture-tenant", p_member: mid });
    expect(markup).toContain("Pending quotations");
    expect(markup).toContain("/app/quotations?owner=fixture-user");
    expect(markup).toContain("Resolve the listed ownership");
    expect(markup).toContain("Unavailable");
    expect(markup).not.toContain("offboarding-form");
    rpc.mockResolvedValue({ data: null, error: { message: "private error" } });
    const unavailable = renderToStaticMarkup(await WorkspaceOffboardingPreview(props));
    expect(unavailable).toContain("Ownership checks could not load");
    expect(unavailable).not.toContain("private error");
    expect(unavailable).not.toContain("offboarding-form");
    rpc.mockResolvedValue({
      data: { owner: false, quotations: 2, products: 0, campaigns: 0, webForms: 0, metaPages: 0 },
      error: null,
    });
    const ready = renderToStaticMarkup(await WorkspaceOffboardingPreview(props));
    expect(ready).toContain("offboarding-form");
  });
});
