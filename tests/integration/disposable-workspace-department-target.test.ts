import { afterAll, describe, expect, it } from "vitest";
import { closePool, expectDbError, orgId, TEST_DATABASE_URL, userId, withSetup } from "./db-helpers";
const url = TEST_DATABASE_URL ? new URL(TEST_DATABASE_URL) : null;
const enabled =
  process.env.AJIX_DISPOSABLE_DEPT_TARGET === "1" &&
  url?.hostname === "127.0.0.1" &&
  url.port === "55439" &&
  url.pathname === "/ajix_dept_target_qa" &&
  !url.search;
afterAll(closePool);
describe.skipIf(!enabled)("monthly department sales target", () => {
  it("counts exact membership, rejects lower scope and requires MFA to save", async () => {
    const org = await orgId("falcon-interiors"),
      other = await orgId("oasis-realty"),
      owner = await userId("owner@falcon.dev"),
      member = await userId("sara@falcon.dev"),
      manager = await userId("manager@falcon.dev");
    let dept: string, otherDept: string;
    await withSetup(
      async (db) => {
        dept = (
          await db.query(
            "insert into public.departments(organization_id,name) values($1,'Synthetic performance dept') returning id",
            [org],
          )
        ).rows[0].id;
        otherDept = (
          await db.query(
            "insert into public.departments(organization_id,name) values($1,'Unrelated department scope') returning id",
            [other],
          )
        ).rows[0].id;
        await db.query(
          "update public.organization_memberships set department_id=$3 where organization_id=$1 and user_id=$2",
          [org, member, dept],
        );
      },
      { email: "owner@falcon.dev", aal: "aal2" },
      async (db) => {
        const query = "select public.workspace_department_sales_targets($1) data";
        const update = "select public.set_workspace_department_sales_target($1,$2,$3,$4,$5) result";
        const data = async () => (await db.query(query, [org])).rows[0].data;
        const before = await data();
        const args = [org, dept, before.month, before.currency, "300.25"];
        expect((await db.query(update, args)).rows[0].result).toBe("saved");
        await expectDbError(db, update, [org, otherDept, before.month, before.currency, "100"], /permission/i);
        await expectDbError(db, query, [other], /permission/i);
        await expectDbError(db, "select target from private.workspace_department_sales_targets", [], /permission/i);
        const assumed = async (sub: string, aal: string) =>
          db.query("select set_config('request.jwt.claims',$1,true)", [
            JSON.stringify({ sub, role: "authenticated", aal }),
          ]);
        const insert =
          "insert into public.deals(organization_id,pipeline_id,stage_id,name,currency,value,owner_id) select $1,pipeline_id,id,'Synthetic department won',$2,$3,$4 from public.pipeline_stages where organization_id=$1 and kind='won' limit 1";
        await db.query(insert, [org, before.currency, "7.25", member]);
        await db.query(insert, [org, before.currency === "USD" ? "AED" : "USD", "98.50", member]);
        await db.query(insert, [org, before.currency, "50.00", manager]);
        const row = (await data()).rows.find((r: { id: string }) => r.id === dept);
        const baseline = before.rows.find((r: { id: string }) => r.id === dept);
        expect(Number(row.won) - Number(baseline.won)).toBeCloseTo(7.25);
        expect(row.target).toBe("300.25");
        await assumed(owner, "aal1");
        await expectDbError(db, update, args, /permission/i);
        await assumed(manager, "aal2");
        await expectDbError(db, query, [org], /permission/i);
      },
    );
  });
});
