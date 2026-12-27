import { Pool } from "pg";
import { describe, expect, it } from "vitest";

const port = Number(process.env.AJIX_BUSINESS_PROFILE_TEST_PORT);
const suite = Number.isInteger(port) && port > 0 && port <= 65535 ? describe : describe.skip;

suite("workspace private business profile", () => {
  it("only lets authorized workspace admins manage legal details, with redacted audit", async () => {
    const pool = new Pool({
      host: "127.0.0.1",
      port,
      database: "ajix_business_profile_qa",
      user: "postgres",
      password: "",
      ssl: false,
    });
    const db = await pool.connect();
    try {
      await db.query("begin");
      const row = (
        await db.query(`select o.id as org,o.owner_user_id as admin,
        (select id from auth.users where email='omar@oasis.dev') as employee,
        (select id from public.organizations where slug='falcon-interiors') as other
        from public.organizations o where o.slug='oasis-realty'`)
      ).rows[0];
      const act = async (sub: string) => {
        await db.query("set local role authenticated");
        await db.query("select set_config('request.jwt.claims',$1,true)", [
          JSON.stringify({ sub, aal: "aal2", role: "authenticated" }),
        ]);
      };
      const denied = async (sql: string, args: unknown[], code: string) => {
        await db.query("savepoint blocked");
        try {
          await expect(db.query(sql, args)).rejects.toMatchObject({ code });
        } finally {
          await db.query("rollback to blocked");
          await db.query("release savepoint blocked");
        }
      };
      const read = "select public.read_workspace_business_profile($1) as details";
      const write = "select public.save_workspace_business_profile($1,$2)";
      const fixture = {
        legal_name: "Synthetic Legal Company",
        trade_license_number: "FIXTURE-982",
        billing_address: "Synthetic billing address",
        company_size: "1-10",
      };
      await act(row.admin);
      await denied(read, [row.other], "42501");
      await denied(write, [row.other, fixture], "42501");
      await denied(write, [row.org, { website: "not allowed" }], "22023");
      await db.query(write, [row.org, fixture]);
      expect((await db.query(read, [row.org])).rows[0].details).toEqual(fixture);
      await act(row.employee);
      await denied(read, [row.org], "42501");
      await denied(write, [row.org, fixture], "42501");
      await denied(
        "select details from private.workspace_business_profiles where organization_id=$1",
        [row.org],
        "42501",
      );
      await db.query("reset role");
      const audit = await db.query(
        `select changes from public.audit_logs
        where organization_id=$1 and action='workspace.business_profile.updated'`,
        [row.org],
      );
      expect(audit.rows).toEqual([
        { changes: { fields: ["billing_address", "company_size", "legal_name", "trade_license_number"] } },
      ]);
      await db.query("update public.organizations set status='offboarding' where id=$1", [row.org]);
      await act(row.admin);
      expect((await db.query(read, [row.org])).rows[0].details).toEqual(fixture);
      await denied(write, [row.org, {}], "42501");
    } finally {
      await db.query("rollback").catch(() => {});
      db.release();
      await pool.end();
    }
  });
});
