import { Pool } from "pg";
import { describe, expect, it } from "vitest";

const port = Number(process.env.AJIX_EMPLOYEE_WELCOME_TEST_PORT);
const suite = Number.isInteger(port) && port > 0 && port <= 65535 ? describe : describe.skip;

suite("persistent employee welcome", () => {
  it("keeps progress isolated by member and workspace and supports skip, complete and reopen", async () => {
    const pool = new Pool({
      host: "127.0.0.1",
      port,
      database: "ajix_employee_welcome_qa",
      user: "postgres",
      password: "",
      ssl: false,
    });
    const db = await pool.connect();
    try {
      await db.query("begin");
      const f = (
        await db.query(`select
    (select id from public.organizations where slug='oasis-realty') as oasis,
    (select id from public.organizations where slug='falcon-interiors') as falcon,
    (select id from auth.users where email='owner@oasis.dev') as owner,
    (select id from auth.users where email='omar@oasis.dev') as employee`)
      ).rows[0];
      const actor = async (sub: string) => {
        await db.query("set local role authenticated");
        await db.query("select set_config('request.jwt.claims',$1,true)", [
          JSON.stringify({ sub, role: "authenticated", aal: "aal2" }),
        ]);
      };
      const read = async (org: string) =>
        (await db.query("select public.read_workspace_employee_welcome($1) as state", [org])).rows[0].state;
      const change = async (org: string, status: string) =>
        db.query("select public.set_workspace_employee_welcome($1,$2)", [org, status]);
      const denied = async (fn: () => Promise<unknown>, code: string) => {
        await db.query("savepoint refused");
        try {
          await expect(fn()).rejects.toMatchObject({ code });
        } finally {
          await db.query("rollback to refused");
          await db.query("release savepoint refused");
        }
      };
      await actor(f.owner);
      expect(await read(f.oasis)).toEqual({ license: "full", status: "pending" });
      await denied(() => read(f.falcon), "42501");
      await denied(() => change(f.falcon, "completed"), "42501");
      await denied(() => change(f.oasis, "wrong"), "22023");
      await change(f.oasis, "skipped");
      expect(await read(f.oasis)).toEqual({ license: "full", status: "skipped" });
      await actor(f.employee);
      expect(await read(f.oasis)).toEqual({ license: "full", status: "pending" });
      await actor(f.owner);
      await change(f.oasis, "pending");
      await change(f.oasis, "completed");
      expect(await read(f.oasis)).toEqual({ license: "full", status: "completed" });
      await denied(() => db.query("select * from private.workspace_employee_welcome"), "42501");
      await db.query("reset role");
      await db.query(
        `insert into public.organization_memberships(organization_id,user_id,role_id)
      select $1,$2,r.id from public.organization_roles r where r.organization_id=$1 and r.key='org_admin'`,
        [f.falcon, f.owner],
      );
      await actor(f.owner);
      expect(await read(f.falcon)).toEqual({ license: "full", status: "pending" });
      await change(f.falcon, "skipped");
      expect(await read(f.falcon)).toEqual({ license: "full", status: "skipped" });
      expect(await read(f.oasis)).toEqual({ license: "full", status: "completed" });
      await change(f.oasis, "pending");
      expect(await read(f.oasis)).toEqual({ license: "full", status: "pending" });
    } finally {
      await db.query("rollback").catch(() => {});
      db.release();
      await pool.end();
    }
  });
});
