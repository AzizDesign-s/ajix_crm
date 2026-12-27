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
)("isolated organizational unit workload", () => {
  it("matches actual authorized task counts, does not expose hidden outcome metadata and denies employee or foreign scope", async () => {
    const [org, other, manager, staff] = await Promise.all([
      orgId("falcon-interiors"),
      orgId("oasis-realty"),
      userId("manager@falcon.dev"),
      userId("rahul@falcon.dev"),
    ]);
    let team = "",
      role = "",
      dept = "",
      deptExpected: { pending: number; overdue: number; completed: number },
      expected: { pending: number; overdue: number; completed: number };
    await withSetup(
      async (db) => {
        const m = (
          await db.query(
            "select team_id,role_id from organization_memberships where organization_id=$1 and user_id=$2",
            [org, manager],
          )
        ).rows[0];
        team = m.team_id;
        dept = (
          await db.query(
            "select id from departments where organization_id=$1 and name='Sales' and archived_at is null",
            [org],
          )
        ).rows[0].id;
        const sara = await userId("sara@falcon.dev");
        await db.query("update organization_memberships set department_id=$1 where organization_id=$2 and user_id=$3", [
          dept,
          org,
          sara,
        ]);
        deptExpected = (
          await db.query(
            "select count(a.id) filter(where a.status in ('open','in_progress'))::int pending,count(a.id) filter(where a.status in ('open','in_progress') and a.due_at<statement_timestamp())::int overdue,count(a.id) filter(where a.status='completed' and a.completed_at>=(((statement_timestamp() at time zone o.timezone)::date-29)::timestamp at time zone o.timezone) and a.completed_at<=statement_timestamp())::int completed from organizations o join organization_memberships m on m.organization_id=o.id and m.department_id=$2 and m.status='active' and m.license_key='full' left join activities a on a.organization_id=o.id and a.owner_id=m.user_id and a.type='task' and a.deleted_at is null where o.id=$1",
            [org, dept],
          )
        ).rows[0];
        expect(deptExpected.pending).toBeGreaterThan(0);
        role = m.role_id;
        expected = (
          await db.query(
            "select count(a.id) filter(where a.status in ('open','in_progress'))::int pending,count(a.id) filter(where a.status in ('open','in_progress') and a.due_at<statement_timestamp())::int overdue,count(a.id) filter(where a.status='completed' and a.completed_at>=(((statement_timestamp() at time zone o.timezone)::date-29)::timestamp at time zone o.timezone) and a.completed_at<=statement_timestamp())::int completed from organizations o join organization_memberships m on m.organization_id=o.id and m.team_id=$2 and m.status='active' and m.license_key='full' left join activities a on a.organization_id=o.id and a.owner_id=m.user_id and a.type='task' and a.deleted_at is null where o.id=$1",
            [org, team],
          )
        ).rows[0];
      },
      { email: "owner@falcon.dev", aal: "aal2" },
      async (db) => {
        const read = async (o: string) =>
          (await db.query("select public.workspace_unit_workload($1) v", [o])).rows[0].v;
        const owner = await read(org);
        expect(owner.scope).toBe("all");
        expect(owner.rows.find((r: { id: string }) => r.id === dept)).toMatchObject({
          kind: "department",
          ...deptExpected,
        });
        expect(owner.rows.find((r: { id: string }) => r.id === team)).toMatchObject(expected);
        await expectDbError(db, "select public.workspace_unit_workload($1)", [other], /forbidden|permission/i);
        await db.query("select set_config('request.jwt.claims',$1,true)", [
          JSON.stringify({ sub: manager, role: "authenticated", aal: "aal1" }),
        ]);
        const scoped = await read(org);
        expect(scoped.scope).toBe("team");
        expect(scoped.rows).toHaveLength(1);
        expect(scoped.rows[0]).toMatchObject({ id: team, kind: "team", ...expected });
        await db.query("reset role");
        await db.query(
          "insert into field_permissions(organization_id,role_id,entity,field,access) values($1,$2,'activity','outcome','hidden') on conflict(role_id,entity,field) do update set access='hidden'",
          [org, role],
        );
        await db.query("set local role authenticated");
        expect((await read(org)).rows[0]).toMatchObject({
          pending: expected.pending,
          overdue: expected.overdue,
          completed: expected.completed,
        });
        await db.query("select set_config('request.jwt.claims',$1,true)", [
          JSON.stringify({ sub: staff, role: "authenticated", aal: "aal1" }),
        ]);
        await expectDbError(db, "select public.workspace_unit_workload($1)", [org], /forbidden|permission/i);
      },
    );
  });
});
