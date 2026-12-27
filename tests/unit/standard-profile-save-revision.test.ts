import { describe, expect, it, vi } from "vitest";
import { z } from "zod";

const { createClient, getCustomFields } = vi.hoisted(() => ({ createClient: vi.fn(), getCustomFields: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("next-intl/server", () => ({ getTranslations: async () => (key: string) => key }));
vi.mock("@/features/crm/lookups", () => ({ getCustomFields }));
vi.mock("@/lib/auth/workspace", () => ({
  getWorkspace: async () => ({
    organization: { id: "28057900-5a3f-4edb-bf80-de69b0b0c2eb" },
    userId: "f0b58902-2dd8-4eb4-8d7e-8d3bf98c9442",
    role: { is_superuser: true },
    accessLevel: "write",
    modules: ["contacts", "companies", "customization"],
    fieldPermissions: [],
  }),
}));
vi.mock("@/lib/supabase/server", () => ({ createClient }));
vi.mock("@/lib/actions", () => ({
  ActionError: Error,
  parseInput: (schema: z.ZodType, input: unknown) => schema.parse(input),
  unwrap: (result: { data: unknown; error: Error | null }) => {
    if (result.error) throw result.error;
    return result.data;
  },
}));
import { saveOwnedRecord } from "@/features/records/crud";

describe("standard CRM edits with a separate custom field editor", () => {
  it("does not query or overwrite custom fields; still applies the exact version filter", async () => {
    for (const [table, entity] of [
      ["contacts", "contact"],
      ["companies", "company"],
    ] as const) {
      const id = "09ded952-44cc-4be5-aa69-13cc864a235a";
      const revision = "2026-12-22T11:22:33.123456+00:00";
      const query = {
        update: vi.fn().mockReturnThis(),
        eq: vi.fn().mockReturnThis(),
        is: vi.fn().mockReturnThis(),
        select: vi.fn().mockReturnThis(),
        maybeSingle: vi.fn().mockResolvedValue({ data: { id }, error: null }),
      };
      createClient.mockResolvedValue({
        from: vi.fn().mockReturnValue(query),
        // This workspace has no record layout.
        rpc: vi.fn().mockResolvedValue({ data: null, error: null }),
      });
      const schema = z.object({ name: z.string(), custom_fields: z.record(z.string(), z.unknown()) });
      expect(
        await saveOwnedRecord({
          table,
          entity,
          prefix: table,
          schema,
          id,
          expectedUpdatedAt: revision,
          input: { name: "Standard change", custom_fields: { existing: "do not replace" } },
        }),
      ).toEqual({ id });
      expect(query.select.mock.calls).toEqual([["id"]]);
      expect(query.update).toHaveBeenCalledExactlyOnceWith({ name: "Standard change" });
      expect(query.eq).toHaveBeenCalledWith("updated_at", revision);
    }
    expect(getCustomFields).not.toHaveBeenCalled();
  });
});
