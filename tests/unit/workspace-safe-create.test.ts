import { describe, expect, it } from "vitest";
import { parseSafeCreate, safeCreateFields } from "@/features/crm/workspace-safe-create-model";
import type { WorkspaceContext } from "@/lib/permissions";
const role = { id: "r", key: "standard", name: "Standard", rank: 10, is_superuser: false };
const ctx = {
  role,
  fieldPermissions: [
    { entity: "lead", field: "email", access: "hidden" },
    { entity: "deal", field: "value", access: "hidden" },
  ],
} as unknown as WorkspaceContext;
const a = "11111111-1111-4111-8111-111111111111",
  b = "22222222-2222-4222-8222-222222222222";
describe("safe creation model", () => {
  it("omits hidden fields and rejects forged owner or hidden values", () => {
    expect(safeCreateFields(ctx, "leads").map((f) => f.key)).not.toContain("email");
    expect(parseSafeCreate(ctx, "leads", { first_name: "QA", status_id: a, owner_id: b })).toBeNull();
    expect(
      parseSafeCreate(ctx, "leads", { first_name: "QA", status_id: a, email: "hidden@example.invalid" }),
    ).toBeNull();
    expect(parseSafeCreate(ctx, "leads", { first_name: " QA ", status_id: a })).toEqual({
      first_name: "QA",
      status_id: a,
    });
  });
  it("requires real identifier shapes and avoids hidden deal value", () => {
    expect(parseSafeCreate(ctx, "deals", { name: "Example", stage_choice: "invalid" })).toBeNull();
    expect(parseSafeCreate(ctx, "deals", { name: "Example", stage_choice: a + ":" + b, value: "100" })).toBeNull();
    expect(parseSafeCreate(ctx, "deals", { name: "Example", stage_choice: a + ":" + b })).toEqual({
      name: "Example",
      pipeline_id: a,
      stage_id: b,
    });
  });
});
