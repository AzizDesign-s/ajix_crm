import { beforeEach, expect, it, vi } from "vitest";
import { createProductCategory } from "@/features/products/category-action";
const m = vi.hoisted(() => ({ permission: vi.fn(), from: vi.fn(), insert: vi.fn(), revalidate: vi.fn() }));
vi.mock("@/lib/auth/workspace", () => ({ requirePermission: m.permission }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ from: m.from }) }));
vi.mock("next/cache", () => ({ revalidatePath: m.revalidate }));
beforeEach(() => {
  vi.resetAllMocks();
  m.permission.mockResolvedValue({
    role: { is_superuser: false },
    modules: ["products"],
    accessLevel: "write",
    permissions: { "products.read": "all", "products.update": "all" },
    fieldPermissions: [],
    organization: { id: "synthetic-org" },
  });
  m.from.mockReturnValue({ insert: m.insert });
  m.insert.mockResolvedValue({ error: null });
});
it("creates the normalized category in the resolved organization and refreshes catalog forms", async () => {
  expect(await createProductCategory("  Design Services  ")).toBe("saved");
  expect(m.insert).toHaveBeenCalledWith({ organization_id: "synthetic-org", name: "Design Services" });
  expect(m.revalidate).toHaveBeenCalledWith("/[locale]/app/products", "page");
  expect(m.revalidate).toHaveBeenCalledWith("/[locale]/app/products/new", "page");
  expect(m.revalidate).toHaveBeenCalledWith("/[locale]/app/products/[id]", "page");
});
it("reports duplicate and database failures without a successful refresh", async () => {
  m.insert.mockResolvedValueOnce({ error: { code: "23505" } });
  expect(await createProductCategory("Design Services")).toBe("duplicate");
  m.insert.mockResolvedValueOnce({ error: { code: "OTHER" } });
  expect(await createProductCategory("Design Services")).toBe("failed");
  expect(m.revalidate).not.toHaveBeenCalled();
});
