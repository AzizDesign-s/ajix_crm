import { afterAll, describe, expect, it } from "vitest";
import { asUser, closePool, expectDbError, getPool, orgId, TEST_DATABASE_URL, userId } from "./db-helpers";

const url = TEST_DATABASE_URL ? new URL(TEST_DATABASE_URL) : null;
const enabled = url?.hostname === "127.0.0.1" && url.pathname === "/ajix_lead_assignment_preview_qa" && !url.search;
afterAll(closePool);

describe.skipIf(!enabled)("scope-safe lead assignment preview", () => {
  it("returns the deterministic least-loaded eligible name, respects limits, and leaves the lead untouched", async () => {
    const [org, other, owner] = await Promise.all([
      orgId("falcon-interiors"),
      orgId("oasis-realty"),
      userId("sara@falcon.dev"),
    ]);
    const db = getPool();
    const lead = (
      await db.query(
        "select l.id from public.leads l join public.lead_statuses s on s.organization_id=l.organization_id and s.id=l.status_id where l.organization_id=$1 and l.owner_id=$2 and l.deleted_at is null and l.archived_at is null and l.converted_at is null and s.category not in ('converted','unqualified') limit 1",
        [org, owner],
      )
    ).rows[0].id;
    const rpc = "select public.preview_workspace_lead_assignment($1,$2,$3) as outcome";
    await asUser({ email: "owner@falcon.dev" }, async (conn) => {
      const run = async (limit: number) => (await conn.query(rpc, [org, lead, limit])).rows[0].outcome;
      const result = await run(500);
      expect(result).toMatchObject({ status: "suggested", name: expect.any(String) });
      expect(Object.keys(result).sort()).toEqual(["name", "status"]);
      expect(await run(500)).toEqual(result);
      await expectDbError(conn, rpc, [org, lead, 0], /invalid workload ceiling/i);
      await expectDbError(conn, rpc, [other, lead, 500], /permission|forbid/i);
      const minimum = (
        await conn.query(
          "select count(*)::int n from public.leads l join public.lead_statuses s on s.organization_id=l.organization_id and s.id=l.status_id where l.organization_id=$1 and l.owner_id=(select id from public.profiles where full_name=$2 limit 1) and l.deleted_at is null and l.archived_at is null and l.converted_at is null and s.category not in ('converted','unqualified')",
          [org, result.name],
        )
      ).rows[0].n as number;
      if (minimum > 0) expect(await run(minimum)).toEqual({ status: "no_candidate" });
      expect(
        (await conn.query("select owner_id from public.leads where organization_id=$1 and id=$2", [org, lead])).rows[0]
          .owner_id,
      ).toBe(owner);
    });
    await asUser({ email: "owner@oasis.dev" }, async (conn) => {
      await expectDbError(conn, rpc, [org, lead, 500], /permission|forbid/i);
    });
  });
});
