import { describe, expect, it } from "vitest";
import { workspaceAuditQuery } from "@/features/settings/workspace-audit-model";

describe("workspace audit list filters", () => {
  it("defaults to the first page with no filters", () => {
    const result = workspaceAuditQuery({});
    expect(result).toMatchObject({ invalid: false, filtered: false, actorType: null, from: null, through: null });
    expect(result.list).toMatchObject({ page: 1, pageSize: 25, from: 0, to: 24 });
  });

  it("uses an inclusive UTC date interval and deterministic pagination", () => {
    const result = workspaceAuditQuery({
      actor_type: "user",
      from: "2026-12-01",
      to: "2026-12-31",
      page: "3",
      size: "10",
    });
    expect(result).toMatchObject({
      invalid: false,
      filtered: true,
      actorType: "user",
      from: "2026-12-01T00:00:00Z",
      through: "2026-12-31T23:59:59.999999Z",
    });
    expect(result.list).toMatchObject({ page: 3, pageSize: 10, from: 20, to: 29 });
  });

  it("marks reversed dates and unsupported page sizes invalid", () => {
    expect(workspaceAuditQuery({ from: "2026-12-31", to: "2026-12-01" }).invalid).toBe(true);
    expect(workspaceAuditQuery({ size: "15" }).invalid).toBe(true);
  });
});

it("accepts exactly one UUID actor filter without broadening scope", () => {
  const actor = "11111111-1111-4111-8111-111111111111";
  expect(workspaceAuditQuery({ actor_id: actor, actor_type: "user" })).toMatchObject({
    invalid: false,
    actorId: actor,
    actorType: "user",
    filtered: true,
  });
  expect(workspaceAuditQuery({ actor_id: [actor, actor] }).invalid).toBe(true);
  expect(workspaceAuditQuery({ actor_id: "not-an-employee" }).invalid).toBe(true);
  expect(workspaceAuditQuery({ actor_id: actor, organization_id: actor }).invalid).toBe(true);
});
