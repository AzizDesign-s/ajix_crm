import { afterAll, describe, expect, it } from "vitest";
import { closePool, expectDbError, orgId, TEST_DATABASE_URL, userId, withSetup } from "./db-helpers";
const url = TEST_DATABASE_URL ? new URL(TEST_DATABASE_URL) : null;
const enabled =
  process.env.AJIX_DISPOSABLE_SAVED_REPORT === "1" &&
  url?.hostname === "127.0.0.1" &&
  url.port === "55439" &&
  url.pathname === "/ajix_workspace_saved_report_qa" &&
  !url.search;
afterAll(closePool);
describe.skipIf(!enabled)("private workspace report definitions", () => {
  it("isolates tenant and account and validates the allowlist", async () => {
    const org = await orgId("falcon-interiors"),
      other = await orgId("oasis-realty");
    const employee = await userId("sara@falcon.dev"),
      owner = await userId("owner@falcon.dev");
    await withSetup(
      async (db) => {
        await db.query(
          `update public.organization_memberships a set role_id=b.role_id
             from public.organization_memberships b
             where a.organization_id=$1 and a.user_id=$2 and b.organization_id=$1 and b.user_id=$3`,
          [org, employee, owner],
        );
      },
      { email: "owner@falcon.dev" },
      async (db) => {
        const save = "select public.workspace_save_report($1,$2,$3,$4)";
        const read = "select * from public.workspace_saved_reports($1)";
        const remove = "select public.workspace_delete_saved_report($1,$2)";
        await db.query(save, [org, "Personal pipeline", "pipeline", 30]);
        const { rows } = await db.query(read, [org]);
        expect(rows).toHaveLength(1);
        expect(rows[0]).toMatchObject({ name: "Personal pipeline", report_kind: "pipeline", range_days: 30 });
        await expectDbError(db, save, [org, "Invalid", "extra", 30], /check constraint/i);
        await expectDbError(db, save, [org, "Invalid", "pipeline", 2], /check constraint/i);
        await expectDbError(db, read, [other], /permission/i);
        await expectDbError(db, "select * from private.workspace_saved_reports", [], /permission/i);
        const claims = async (sub: string) =>
          db.query("select set_config('request.jwt.claims',$1,true)", [
            JSON.stringify({ sub, role: "authenticated", aal: "aal1" }),
          ]);
        await claims(employee);
        const access = await db.query("select private.has_permission($1,'reports.read') allowed", [org]);
        expect(access.rows[0]?.allowed).toBe(true);
        expect((await db.query(read, [org])).rows).toEqual([]);
        await db.query(remove, [org, rows[0].id]);
        await claims(owner);
        expect((await db.query(read, [org])).rows).toHaveLength(1);
        await db.query(remove, [org, rows[0].id]);
        expect((await db.query(read, [org])).rows).toEqual([]);
      },
    );
  });
});
