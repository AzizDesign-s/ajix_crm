import { Pool } from "pg";
import { describe, expect, it } from "vitest";
const port = Number(process.env.AJIX_PERSONAL_TARGET_TEST_PORT);
const suite = Number.isInteger(port) && port > 0 && port <= 65535 ? describe : describe.skip;
suite("employee monthly sales targets", () => {
  it("allocates without changing organization targets and never grants visibility of another target", async () => {
    const pool = new Pool({
      host: "127.0.0.1",
      port,
      database: "ajix_personal_targets_qa",
      user: "postgres",
      password: "",
      ssl: false,
    });
    const db = await pool.connect();
    try {
      await db.query("begin");
      const f = (
        await db.query(`select o.id as org,o.owner_user_id as admin,
    (select id from auth.users where email='omar@oasis.dev') as employee,
    (select m.id from public.organization_memberships m join auth.users u on u.id=m.user_id where m.organization_id=o.id and u.email='omar@oasis.dev') as member,
    (select m.id from public.organization_memberships m join public.organizations x on x.id=m.organization_id where x.slug='falcon-interiors' limit 1) as foreign_member
    from public.organizations o where o.slug='oasis-realty'`)
      ).rows[0];
      const act = async (sub: string, aal = "aal2") => {
        await db.query("set local role authenticated");
        await db.query("select set_config('request.jwt.claims',$1,true)", [
          JSON.stringify({ sub, aal, role: "authenticated" }),
        ]);
      };
      const read = async () =>
        (await db.query("select public.workspace_personal_sales_target($1) as vals", [f.org])).rows[0].vals;
      const assign = async (id: string, month: string, currency: string, target: string) =>
        (
          await db.query("select public.set_workspace_personal_sales_target($1,$2,$3,$4,$5) as status", [
            f.org,
            id,
            month,
            currency,
            target,
          ])
        ).rows[0].status;
      const denied = async (fn: () => Promise<unknown>, code: string) => {
        await db.query("savepoint blocked");
        try {
          await expect(fn()).rejects.toMatchObject({ code });
        } finally {
          await db.query("rollback to blocked");
          await db.query("release savepoint blocked");
        }
      };
      await act(f.admin);
      const initial = await read();
      expect(initial.target).toBeNull();
      await act(f.admin, "aal1");
      await denied(() => assign(f.member, initial.month, initial.currency, "50"), "42501");
      await act(f.employee);
      await denied(() => assign(f.member, initial.month, initial.currency, "50"), "42501");
      const initialEmployee = await read();
      await act(f.admin);
      await denied(() => assign(f.foreign_member, initial.month, initial.currency, "50"), "42501");
      expect(await assign(f.member, "2020-01-01", initial.currency, "50")).toBe("stale");
      expect(await assign(f.member, initial.month, initial.currency, "50")).toBe("saved");
      expect((await read()).target).toBeNull();
      await db.query("reset role");
      const stage = (
        await db.query(
          "select id,pipeline_id from public.pipeline_stages where organization_id=$1 and kind='won' limit 1",
          [f.org],
        )
      ).rows[0];
      await db.query(
        `insert into public.deals(organization_id,owner_id,stage_id,pipeline_id,name,value,currency)
    values($1,$2,$4,$5,'Synthetic win',25,$6),($1,$2,$4,$5,'Other currency',200,$7),($1,$3,$4,$5,'Other owner',200,$6)`,
        [
          f.org,
          f.employee,
          f.admin,
          stage.id,
          stage.pipeline_id,
          initial.currency,
          initial.currency === "AED" ? "USD" : "AED",
        ],
      );
      await act(f.employee);
      const actual = await read();
      expect(Number(actual.target)).toBe(50);
      expect(Number(actual.achieved) - Number(initialEmployee.achieved)).toBe(25);
      expect(Number(actual.percentage)).toBeCloseTo(Number(actual.achieved) * 2, 1);
      await denied(() => db.query("select * from private.workspace_personal_sales_targets"), "42501");
      await db.query("reset role");
      expect(
        (
          await db.query(
            "select count(*)::int as n from private.workspace_monthly_sales_targets where organization_id=$1",
            [f.org],
          )
        ).rows[0].n,
      ).toBe(0);
      expect(
        (
          await db.query(
            "select changes from public.audit_logs where organization_id=$1 and action='employee_sales_target.configured'",
            [f.org],
          )
        ).rows,
      ).toEqual([{ changes: { month_start: initial.month, currency: initial.currency } }]);
    } finally {
      await db.query("rollback").catch(() => {});
      db.release();
      await pool.end();
    }
  });
});
