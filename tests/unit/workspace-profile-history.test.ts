import { describe, expect, it } from "vitest";
import {
  profileActivitySnapshot,
  profileHistoryOrganization,
} from "@/features/settings/workspace-profile-history-model";
import type { WorkspaceContext } from "@/lib/permissions";
const org = "11111111-1111-4111-8111-111111111111";
const ctx = {
  organization: { id: org },
  role: { is_superuser: false },
  accessLevel: "read",
  modules: ["settings"],
  permissions: { "settings.manage": "all", "audit.read": "all" },
} as unknown as WorkspaceContext;
describe("organization profile history metadata", () => {
  it("requires current organization and both capabilities", () => {
    expect(profileHistoryOrganization(ctx)).toBe(org);
    expect(profileHistoryOrganization({ ...ctx, permissions: { "settings.manage": "all" } })).toBeNull();
    expect(profileHistoryOrganization({ ...ctx, permissions: { "audit.read": "all" } })).toBeNull();
  });
  it("accepts only exact profile event types and allowlisted metadata, never value payloads", () => {
    const e = {
      id: org,
      action: "workspace.organization_profile.updated",
      entity_type: "workspace_organization_profile",
      actor_id: null,
      actor_type: "system",
      created_at: "2026-12-25T10:00:00+00:00",
      changes: { fields: ["city"], secret: "do not expose" },
    };
    expect(profileActivitySnapshot([e])?.rows[0]?.changes).toEqual({ fields: ["city"] });
    expect(profileActivitySnapshot([{ ...e, entity_type: "workspace_business_profile" }])).toBeNull();
    expect(profileActivitySnapshot([{ ...e, changes: { fields: ["unknown"] } }])).toBeNull();
    expect(profileActivitySnapshot([])).toEqual({ rows: [], limited: false });
  });
});
