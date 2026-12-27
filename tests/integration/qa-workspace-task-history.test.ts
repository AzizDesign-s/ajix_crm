import { afterAll, describe, expect, it } from "vitest";
import { closePool, expectDbError, orgId, TEST_DATABASE_URL, userId, withSetup } from "./db-helpers";
const target = TEST_DATABASE_URL ? new URL(TEST_DATABASE_URL) : null;
afterAll(closePool);
describe.skipIf(
  !target ||
    target.hostname !== "127.0.0.1" ||
    target.port !== "55422" ||
    target.pathname !== "/postgres" ||
    Boolean(target.search),
)("isolated task history", () => {
  it("captures only actual task updates and reprojects metadata through current parent and field scope", async () => {
    const [org, owner, rahul] = await Promise.all([
      orgId("falcon-interiors"),
      userId("owner@falcon.dev"),
      userId("rahul@falcon.dev"),
    ]);
    let task = "";
    await withSetup(
      async (db) => {
        task = (
          await db.query(
            "insert into activities(organization_id,type,subject,owner_id,created_by) values($1,'task','QA rollback task history',$2,$2) returning id",
            [org, owner],
          )
        ).rows[0].id;
        await db.query("update activities set priority='high' where id=$1", [task]);
        await db.query("update activities set priority='high' where id=$1", [task]);
        await db.query("update activities set status='completed',completed_at=now() where id=$1", [task]);
      },
      { email: "owner@falcon.dev", aal: "aal2" },
      async (db) => {
        const r = await db.query("select public.workspace_task_history($1,$2) d", [org, task]);
        expect(r.rows[0].d).toMatchObject({
          created_at: expect.any(String),
          events: [
            { fields: ["completed_at", "status"], from_status: "open", to_status: "completed" },
            { fields: ["priority"], from_status: null, to_status: null },
          ],
        });
        await db.query("select set_config('request.jwt.claims',$1,true)", [
          JSON.stringify({ sub: rahul, role: "authenticated", aal: "aal2" }),
        ]);
        await expectDbError(db, "select public.workspace_task_history($1,$2)", [org, task], /permission/i);
        await expectDbError(db, "select * from private.workspace_task_history", [], /permission/i);
      },
    );
  });
  it("suppresses hidden-only outcome changes while retaining independently visible changes", async () => {
    const [org, staff] = await Promise.all([orgId("falcon-interiors"), userId("rahul@falcon.dev")]);
    let task = "";
    await withSetup(
      async (db) => {
        const role = (
          await db.query("select role_id from organization_memberships where organization_id=$1 and user_id=$2", [
            org,
            staff,
          ])
        ).rows[0].role_id;
        for (const field of ["outcome"]) {
          await db.query(
            "insert into field_permissions(organization_id,role_id,entity,field,access) values($1,$2,'activity',$3,'hidden') on conflict(role_id,entity,field) do update set access='hidden'",
            [org, role, field],
          );
        }
        task = (
          await db.query(
            "insert into activities(organization_id,type,subject,owner_id,created_by) values($1,'task','QA rollback field history',$2,$2) returning id",
            [org, staff],
          )
        ).rows[0].id;
        await db.query("update activities set outcome='QA private change' where id=$1", [task]);
        await db.query("update activities set outcome='QA another private change',priority='high' where id=$1", [task]);
      },
      { email: "rahul@falcon.dev", aal: "aal2" },
      async (db) => {
        const r = await db.query("select public.workspace_task_history($1,$2) d", [org, task]);
        expect(r.rows[0].d.events).toEqual([
          { id: expect.any(String), at: expect.any(String), fields: ["priority"], from_status: null, to_status: null },
        ]);
        expect(JSON.stringify(r.rows[0].d)).not.toContain("QA private change");
      },
    );
  });
});
