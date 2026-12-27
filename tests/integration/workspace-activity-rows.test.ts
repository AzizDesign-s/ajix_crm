import type { PoolClient } from "pg";
import { afterAll, describe, expect, it } from "vitest";
import { closePool, expectDbError, orgId, TEST_DATABASE_URL, userId, withSetup } from "./db-helpers";

afterAll(closePool);
const owner = { email: "owner@falcon.dev", aal: "aal2" as const };
const become = (db: PoolClient, sub: string) =>
  db.query("select set_config('request.jwt.claims',$1,true)", [
    JSON.stringify({ sub, role: "authenticated", aal: "aal2" }),
  ]);

describe.skipIf(!TEST_DATABASE_URL)("activity rows and starred customers", () => {
  it("returns exactly the activities the table policy allows", async () => {
    const [org, other] = [await orgId("falcon-interiors"), await orgId("oasis-realty")];
    const [sara, rahul] = [await userId("sara@falcon.dev"), await userId("rahul@falcon.dev")];
    const add = (db: PoolClient, subject: string, who: string, by: string) =>
      db.query(
        "insert into public.activities(organization_id,type,subject,owner_id,created_by,status,direction,duration_minutes) values($1,'call',$2,$3,$4,'completed','inbound',7)",
        [org, subject, who, by],
      );
    await withSetup(
      async (db) => {
        await add(db, "QA rows mine", sara, sara);
        await add(db, "QA rows given", sara, rahul);
        await add(db, "QA rows colleague", rahul, rahul);
      },
      owner,
      async (db) => {
        const rows = async (mine = false) =>
          (
            await db.query(
              "select subject,direction,duration_minutes from public.workspace_activity_rows($1,'call',$2) where subject like 'QA rows%' order by subject",
              [org, mine],
            )
          ).rows;
        expect(await rows()).toHaveLength(3);
        await become(db, sara);
        // The policy and the function must agree on every activity, not only on these.
        const policy = await db.query(
          "select id from public.activities where organization_id=$1 and deleted_at is null order by id",
          [org],
        );
        const same = await db.query("select id from public.workspace_activity_rows($1) order by id", [org]);
        expect(same.rows).toEqual(policy.rows);
        expect((await rows()).map((row) => row.subject)).toEqual(["QA rows given", "QA rows mine"]);
        expect(await rows(true)).toEqual([{ subject: "QA rows mine", direction: "inbound", duration_minutes: 7 }]);
        await expectDbError(db, "select * from public.workspace_activity_rows($1)", [other], /permission/i);
      },
    );
  });

  it("lists only the person's own starred customers they can still open", async () => {
    const org = await orgId("falcon-interiors");
    const [sara, rahul] = [await userId("sara@falcon.dev"), await userId("rahul@falcon.dev")];
    await withSetup(
      async (db) => {
        const company = async (name: string, who: string, star: string) =>
          db.query(
            "with c as (insert into public.companies(organization_id,name,owner_id) values($1,$2,$3) returning id) insert into public.favorites(organization_id,user_id,entity_type,entity_id) select $1,$4,'company',id from c",
            [org, name, who, star],
          );
        await company("QA star own", sara, sara);
        await company("QA star not mine", rahul, sara);
        await company("QA star by colleague", sara, rahul);
      },
      owner,
      async (db) => {
        await become(db, sara);
        const { rows } = await db.query("select public.workspace_starred_customers($1) data", [org]);
        const names = (rows[0].data as { name: string }[])
          .map((row) => row.name)
          .filter((n) => n.startsWith("QA star"));
        const visible = await db.query("select name from public.companies where name like 'QA star%' order by name");
        expect(names).toContain("QA star own");
        expect(names).not.toContain("QA star by colleague");
        // Starring never opens a record that the companies policy hides.
        expect(names.every((n) => visible.rows.some((row) => row.name === n))).toBe(true);
      },
    );
  });
});
