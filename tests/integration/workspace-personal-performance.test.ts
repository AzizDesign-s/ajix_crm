import { Pool } from "pg";
import { describe, expect, it } from "vitest";
const port = Number(process.env.AJIX_PERFORMANCE_TEST_PORT);
const suite = Number.isInteger(port) && port > 0 && port <= 65535 ? describe : describe.skip;
suite("personal performance tenant isolation", () => {
  it("counts only own current records and never reveals a hidden deal value", async () => {
    const pool = new Pool({
      host: "127.0.0.1",
      port,
      database: "ajix_personal_performance_qa",
      user: "postgres",
      password: "",
      ssl: false,
    });
    const db = await pool.connect();
    try {
      await db.query("begin");
      const f = (
        await db.query(`select o.id as org,o.owner_user_id as owner,btrim(o.currency) as currency,
    (select id from auth.users where email='omar@oasis.dev') as actor,
    (select id from public.organizations where slug='falcon-interiors') as other
    from public.organizations o where o.slug='oasis-realty'`)
      ).rows[0];
      const role = (
        await db.query(
          "insert into public.organization_roles(organization_id,key,name,rank) values ($1,'qa_personal_perf','QA personal',5) returning id",
          [f.org],
        )
      ).rows[0].id;
      await db.query(
        "insert into public.role_permissions(organization_id,role_id,permission_key,scope) select $1,$2,k,'own'::public.record_scope from unnest(array['leads.read','deals.read','activities.read']) as k",
        [f.org, role],
      );
      await db.query("update public.organization_memberships set role_id=$1 where organization_id=$2 and user_id=$3", [
        role,
        f.org,
        f.actor,
      ]);
      const act = async () => {
        await db.query("set local role authenticated");
        await db.query("select set_config('request.jwt.claims',$1,true)", [
          JSON.stringify({ sub: f.actor, role: "authenticated", aal: "aal2" }),
        ]);
      };
      const get = async (org: string, days = 30) =>
        (await db.query("select public.workspace_personal_performance($1,$2) as values", [org, days])).rows[0].values;
      const denied = async (fn: () => Promise<unknown>, code: string) => {
        await db.query("savepoint refused");
        try {
          await expect(fn()).rejects.toMatchObject({ code });
        } finally {
          await db.query("rollback to refused");
          await db.query("release savepoint refused");
        }
      };
      await act();
      expect(
        (await db.query("select public.workspace_personal_performance_available($1) as yes", [f.org])).rows[0].yes,
      ).toBe(true);
      expect(
        (await db.query("select public.workspace_personal_performance_available($1) as yes", [f.other])).rows[0].yes,
      ).toBe(false);
      await denied(() => get(f.other), "42501");
      await denied(() => get(f.org, 1000), "22023");
      const before = await get(f.org);
      await db.query("reset role");
      await db.query(
        "insert into public.leads(organization_id,owner_id,first_name) values ($1,$2,'Personal fixture'),($1,$3,'Other fixture')",
        [f.org, f.actor, f.owner],
      );
      await db.query(
        `insert into public.activities(organization_id,owner_id,type,status,subject,completed_at)
    values ($1,$2,'task','completed','Personal task',now()),($1,$3,'task','completed','Other task',now())`,
        [f.org, f.actor, f.owner],
      );
      const stage = (
        await db.query(
          "select pipeline_id,id from public.pipeline_stages where organization_id=$1 and kind='won' limit 1",
          [f.org],
        )
      ).rows[0];
      await db.query(
        `insert into public.deals(organization_id,owner_id,pipeline_id,stage_id,name,value,currency)
    values ($1,$2,$4,$5,'Personal home currency',20,$6),($1,$2,$4,$5,'Personal alternate currency',999,$7),($1,$3,$4,$5,'Other owner',999,$6)`,
        [f.org, f.actor, f.owner, stage.pipeline_id, stage.id, f.currency, f.currency === "USD" ? "AED" : "USD"],
      );
      await act();
      const after = await get(f.org);
      expect(after.currency).toBe(f.currency);
      expect(after.leads - before.leads).toBe(1);
      expect(after.completed - before.completed).toBe(1);
      expect(after.won - before.won).toBe(2);
      expect(Number(after.won_value) - Number(before.won_value)).toBe(20);
      expect(after.other_currency_won - before.other_currency_won).toBe(1);
      await db.query("reset role");
      await db.query(
        "insert into public.field_permissions(organization_id,role_id,entity,field,access) values ($1,$2,'deal','value','hidden')",
        [f.org, role],
      );
      await act();
      expect(await get(f.org)).toMatchObject({ won: after.won, won_value: null, other_currency_won: null });
    } finally {
      await db.query("rollback").catch(() => {});
      db.release();
      await pool.end();
    }
  });
});
