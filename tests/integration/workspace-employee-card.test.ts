import { Pool } from "pg";
import { describe, expect, it } from "vitest";
const port = Number(process.env.AJIX_EMPLOYEE_CARD_TEST_PORT);
const suite = Number.isInteger(port) && port > 0 && port <= 65535 ? describe : describe.skip;
suite("employee card projection", () => {
  it("permits self and verified in-tenant managers without exposing contacts or sessions", async () => {
    const pool = new Pool({
      host: "127.0.0.1",
      port,
      database: "ajix_employee_card_qa",
      user: "postgres",
      password: "",
      ssl: false,
    });
    const db = await pool.connect();
    try {
      await db.query("begin");
      const f = (
        await db.query(`select o.id as org,o.owner_user_id as manager,
    (select id from auth.users where email='omar@oasis.dev') as employee,
    (select m.id from public.organization_memberships m join auth.users u on u.id=m.user_id where m.organization_id=o.id and u.email='omar@oasis.dev') as member,
    (select m.id from public.organization_memberships m where m.organization_id=o.id and m.user_id=o.owner_user_id) as manager_member,
    (select id from public.organizations where slug='falcon-interiors') as foreign_org
    from public.organizations o where o.slug='oasis-realty'`)
      ).rows[0];
      const dept = (
        await db.query(
          "insert into public.departments(organization_id,name) values($1,'Synthetic Department') returning id",
          [f.org],
        )
      ).rows[0].id;
      const team = (
        await db.query(
          "insert into public.teams(organization_id,name,department_id) values($1,'Synthetic Team',$2) returning id",
          [f.org, dept],
        )
      ).rows[0].id;
      const branch = (
        await db.query(
          "insert into public.workspace_branches(organization_id,code,name,timezone) values($1,'QA','Synthetic Branch','UTC') returning id",
          [f.org],
        )
      ).rows[0].id;
      await db.query(
        "update public.organization_memberships set team_id=$1,department_id=$2,branch_id=$3 where id=$4",
        [team, dept, branch, f.member],
      );
      const act = async (sub: string, aal = "aal2") => {
        await db.query("set local role authenticated");
        await db.query("select set_config('request.jwt.claims',$1,true)", [
          JSON.stringify({ sub, aal, role: "authenticated" }),
        ]);
      };
      const read = async (org: string, id: string) =>
        (await db.query("select public.workspace_employee_card($1,$2) as card", [org, id])).rows[0].card;
      const deny = async (fn: () => Promise<unknown>) => {
        await db.query("savepoint blocked");
        try {
          await expect(fn()).rejects.toMatchObject({ code: "42501" });
        } finally {
          await db.query("rollback to blocked");
          await db.query("release savepoint blocked");
        }
      };
      await act(f.employee, "aal1");
      const own = await read(f.org, f.member);
      expect(own).toMatchObject({
        scope: "own",
        license: "full",
        status: "active",
        team: "Synthetic Team",
        department: "Synthetic Department",
        branch: "Synthetic Branch",
      });
      expect(Object.keys(own).sort()).toEqual([
        "branch",
        "department",
        "display_name",
        "job_title",
        "license",
        "role",
        "scope",
        "status",
        "team",
      ]);
      await deny(() => read(f.org, f.manager_member));
      await deny(() => read(f.foreign_org, f.member));
      await act(f.manager, "aal1");
      await deny(() => read(f.org, f.member));
      await act(f.manager);
      expect(await read(f.org, f.member)).toEqual({ ...own, scope: "manager" });
      await deny(() => read(f.foreign_org, f.member));
      await db.query("reset role");
      await db.query("update public.organization_memberships set status='deactivated' where id=$1", [f.member]);
      await act(f.employee);
      await deny(() => read(f.org, f.member));
      await act(f.manager);
      expect(await read(f.org, f.member)).toMatchObject({ scope: "manager", status: "deactivated" });
    } finally {
      await db.query("rollback").catch(() => {});
      db.release();
      await pool.end();
    }
  });
});
