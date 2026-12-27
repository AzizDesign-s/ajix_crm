import { Pool } from "pg";
import { describe, expect, it } from "vitest";

const port = Number(process.env.AJIX_DEPARTMENTS_TEST_PORT);
const suite = Number.isInteger(port) && port > 0 && port <= 65535 ? describe : describe.skip;

suite("workspace department lifecycle", () => {
  it("keeps archived assignments, rejects new attachments and audits manager changes", async () => {
    const pool = new Pool({
      host: "127.0.0.1",
      port,
      database: "ajix_departments_qa",
      user: "postgres",
      password: "",
      ssl: false,
    });
    const db = await pool.connect();
    try {
      await db.query("begin");
      const { org, admin, head, employee, foreign } = (
        await db.query(`select o.id as org,o.owner_user_id as admin,
        (select id from public.organization_memberships where organization_id=o.id and user_id=o.owner_user_id) as head,
        (select id from auth.users where email='omar@oasis.dev') as employee,
        (select m.id from public.organization_memberships m join public.organizations x on x.id=m.organization_id where x.slug='falcon-interiors' limit 1) as foreign
        from public.organizations o where o.slug='oasis-realty'`)
      ).rows[0];
      const actor = async (sub: string) => {
        await db.query("set local role authenticated");
        await db.query("select set_config('request.jwt.claims',$1,true)", [
          JSON.stringify({ sub, aal: "aal2", role: "authenticated" }),
        ]);
      };
      const denied = async (sql: string, args: unknown[], code: string) => {
        await db.query("savepoint refused");
        try {
          await expect(db.query(sql, args)).rejects.toMatchObject({ code });
        } finally {
          await db.query("rollback to refused");
          await db.query("release savepoint refused");
        }
      };
      const change = "select public.change_workspace_department($1,$2,$3,$4,$5,$6,$7) as id";
      await actor(employee);
      await denied(change, [org, null, "save", "Fixture", null, null, false], "42501");
      await actor(admin);
      await denied(change, [org, null, "save", "Fixture", null, foreign, false], "P0001");
      const department = (
        await db.query(change, [org, null, "save", "Fixture department", "Synthetic detail", head, false])
      ).rows[0].id;
      await db.query(change, [org, department, "save", "Updated fixture department", "Synthetic detail", head, false]);
      await denied("delete from public.departments where id=$1", [department], "42501");
      await denied(change, [org, department, "archive", null, null, null, false], "22023");
      await db.query("reset role");
      const team = (
        await db.query(
          `insert into public.teams(organization_id,name,department_id)
        values ($1,'Fixture team',$2) returning id`,
          [org, department],
        )
      ).rows[0].id;
      await db.query("update public.organization_memberships set department_id=$1 where id=$2", [department, head]);
      await actor(admin);
      await db.query(change, [org, department, "archive", null, null, null, true]);
      expect(
        (await db.query("select archived_at from public.workspace_departments($1) where id=$2", [org, department]))
          .rows[0].archived_at,
      ).toBeTruthy();
      await db.query("reset role");
      expect((await db.query("select department_id from public.teams where id=$1", [team])).rows[0].department_id).toBe(
        department,
      );
      expect(
        (await db.query("select department_id from public.organization_memberships where id=$1", [head])).rows[0]
          .department_id,
      ).toBe(department);
      await denied(
        "insert into public.teams(organization_id,name,department_id) values ($1,'Should not attach',$2)",
        [org, department],
        "P0001",
      );
      await actor(admin);
      await db.query(change, [org, department, "reactivate", null, null, null, true]);
      expect(
        (await db.query("select archived_at from public.workspace_departments($1) where id=$2", [org, department]))
          .rows[0].archived_at,
      ).toBeNull();
      await db.query("reset role");
      const audited = await db.query(
        "select action from public.audit_logs where organization_id=$1 and entity_id=$2 and entity_type='departments' order by action",
        [org, department],
      );
      expect(audited.rows.map((r) => r.action)).toEqual([
        "department.archived",
        "department.created",
        "department.reactivated",
        "department.updated",
      ]);
    } finally {
      await db.query("rollback").catch(() => {});
      db.release();
      await pool.end();
    }
  });
});
