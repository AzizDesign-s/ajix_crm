import { Pool } from "pg";
import { describe, expect, it } from "vitest";

const port = Number(process.env.AJIX_OFFBOARDING_TEST_PORT);
const suite = Number.isInteger(port) && port > 0 && port <= 65535 ? describe : describe.skip;

suite("atomic workspace offboarding", () => {
  it("reassigns supported work and deactivates atomically, preserving history and tenant boundaries", async () => {
    const pool = new Pool({
      host: "127.0.0.1",
      port,
      database: "ajix_atomic_offboarding_qa",
      user: "postgres",
      password: "",
      ssl: false,
    });
    const db = await pool.connect();
    try {
      await db.query("begin");
      const f = (
        await db.query(`select o.id as org, o.owner_user_id as owner,
        (select m.id from public.organization_memberships m where m.organization_id=o.id and m.user_id=o.owner_user_id) as dst,
        (select m.id from public.organization_memberships m join auth.users u on u.id=m.user_id where m.organization_id=o.id and u.email='omar@oasis.dev') as src,
        (select id from auth.users where email='omar@oasis.dev') as src_uid,
        (select m.id from public.organization_memberships m join public.organizations x on x.id=m.organization_id where x.slug='falcon-interiors' limit 1) as foreign
        from public.organizations o where o.slug='oasis-realty'`)
      ).rows[0];
      await db.query("update public.organization_memberships set license_key='full' where id in ($1,$2)", [
        f.src,
        f.dst,
      ]);
      const lead = (
        await db.query(
          "insert into public.leads(organization_id,first_name,owner_id,created_by) values ($1,'Synthetic offboarding',$2,$2) returning id",
          [f.org, f.src_uid],
        )
      ).rows[0].id;
      const item = (
        await db.query(
          "insert into public.activities(organization_id,type,subject,status,owner_id) values ($1,'task','Historical fixture','completed',$2) returning id",
          [f.org, f.src_uid],
        )
      ).rows[0].id;
      const blocker = (
        await db.query(
          "insert into public.web_forms(organization_id,name,default_owner_id) values ($1,'Intake fixture',$2) returning id",
          [f.org, f.src_uid],
        )
      ).rows[0].id;
      const act = async (sub: string, aal: string) => {
        await db.query("set local role authenticated");
        await db.query("select set_config('request.jwt.claims',$1,true)", [
          JSON.stringify({ sub, aal, role: "authenticated" }),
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
      const offboard = "select public.complete_workspace_offboarding($1,$2,$3,$4) as counts";
      await act(f.src_uid, "aal2");
      await denied(offboard, [f.org, f.src, f.dst, true], "42501");
      await act(f.owner, "aal1");
      await denied(offboard, [f.org, f.src, f.dst, true], "42501");
      await act(f.owner, "aal2");
      await denied(offboard, [f.org, f.src, f.dst, false], "42501");
      await denied(offboard, [f.org, f.src, f.foreign, true], "P0001");
      await denied(offboard, [f.org, f.src, f.dst, true], "P0001");
      await db.query("reset role");
      expect((await db.query("select owner_id from public.leads where id=$1", [lead])).rows[0].owner_id).toBe(
        f.src_uid,
      );
      await db.query("update public.web_forms set is_active=false where id=$1", [blocker]);
      await act(f.owner, "aal2");
      expect((await db.query(offboard, [f.org, f.src, f.dst, true])).rows[0].counts.leads).toBeGreaterThanOrEqual(1);
      await db.query("reset role");
      expect((await db.query("select owner_id,created_by from public.leads where id=$1", [lead])).rows[0]).toEqual({
        owner_id: f.owner,
        created_by: f.src_uid,
      });
      expect(
        (await db.query("select status from public.organization_memberships where id=$1", [f.src])).rows[0].status,
      ).toBe("deactivated");
      expect((await db.query("select owner_id from public.activities where id=$1", [item])).rows[0].owner_id).toBe(
        f.src_uid,
      );
      await denied("update public.leads set owner_id=$1 where id=$2", [f.src_uid, lead], "P0001");
      expect(
        (
          await db.query(
            "select actor_id from public.audit_logs where organization_id=$1 and action='workspace.member_offboarded'",
            [f.org],
          )
        ).rows,
      ).toEqual([{ actor_id: f.owner }]);
    } finally {
      await db.query("rollback").catch(() => {});
      db.release();
      await pool.end();
    }
  });
});
