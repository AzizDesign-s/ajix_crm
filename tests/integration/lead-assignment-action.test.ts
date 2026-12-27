import { Pool } from "pg";
import { describe, expect, it } from "vitest";

const port = Number(process.env.AJIX_LEAD_ASSIGNMENT_TEST_PORT);
const suite = Number.isInteger(port) && port > 0 && port <= 65535 ? describe : describe.skip;

suite("lead owner action authorization", () => {
  it("blocks direct owner writes without leads.assign and preserves trusted workflows", async () => {
    const pool = new Pool({
      host: "127.0.0.1",
      port,
      database: "ajix_lead_assignment_qa",
      user: "postgres",
      password: "",
      ssl: false,
    });
    const db = await pool.connect();
    try {
      await db.query("begin");
      const f = (
        await db.query(`select o.id as org,o.owner_user_id as owner,
     (select id from auth.users where email='omar@oasis.dev') as actor,
     (select id from auth.users where email='owner@falcon.dev') as foreign_owner,
     (select id from public.organizations where slug='falcon-interiors') as falcon
     from public.organizations o where o.slug='oasis-realty'`)
      ).rows[0];
      const team = (
        await db.query("insert into public.teams(organization_id,name) values ($1,'Assignment fixture') returning id", [
          f.org,
        ])
      ).rows[0].id;
      const role = (
        await db.query(
          "insert into public.organization_roles(organization_id,key,name,rank) values ($1,'qa_assign','QA assign',5) returning id",
          [f.org],
        )
      ).rows[0].id;
      await db.query(
        "insert into public.role_permissions(organization_id,role_id,permission_key,scope) select $1,$2,k,'team'::public.record_scope from unnest(array['leads.read','leads.create','leads.update']) as k",
        [f.org, role],
      );
      await db.query(
        "update public.organization_memberships set role_id=$1,team_id=$2 where organization_id=$3 and user_id=$4",
        [role, team, f.org, f.actor],
      );
      const recipient = (
        await db.query("insert into auth.users(email) values ('eligible-assignee@example.test') returning id")
      ).rows[0].id;
      const receiver = (
        await db.query(
          "insert into public.organization_memberships(organization_id,user_id,role_id,team_id) values ($1,$2,$3,$4) returning id",
          [f.org, recipient, role, team],
        )
      ).rows[0].id;
      const act = async (sub: string) => {
        await db.query("set local role authenticated");
        await db.query("select set_config('request.jwt.claims',$1,true)", [
          JSON.stringify({ sub, role: "authenticated", aal: "aal2" }),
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
      await act(f.actor);
      const lead = (
        await db.query(
          "insert into public.leads(organization_id,first_name) values ($1,'Assignment fixture') returning id,owner_id",
          [f.org],
        )
      ).rows[0];
      expect(lead.owner_id).toBe(f.actor);
      expect(
        (await db.query("update public.leads set first_name='Edited fixture' where id=$1", [lead.id])).rowCount,
      ).toBe(1);
      const assign = "update public.leads set owner_id=$1 where id=$2";
      await denied(assign, [recipient, lead.id], "42501");
      await db.query("reset role");
      await db.query(
        "insert into public.role_permissions(organization_id,role_id,permission_key,scope) values ($1,$2,'leads.assign','team')",
        [f.org, role],
      );
      await act(f.actor);
      await denied(assign, [f.owner, lead.id], "42501");
      await denied(assign, [f.foreign_owner, lead.id], "P0001");
      expect((await db.query(assign, [recipient, lead.id])).rowCount).toBe(1);
      await act(f.owner);
      const dst = (
        await db.query("select id from public.organization_memberships where organization_id=$1 and user_id=$2", [
          f.org,
          f.owner,
        ])
      ).rows[0].id;
      const done = await db.query("select public.complete_workspace_offboarding($1,$2,$3,true) as result", [
        f.org,
        receiver,
        dst,
      ]);
      expect(done.rows[0].result.leads).toBe(1);
      await db.query("reset role");
      expect((await db.query("select owner_id from public.leads where id=$1", [lead.id])).rows[0].owner_id).toBe(
        f.owner,
      );
      const intake = (
        await db.query(
          `insert into public.web_forms(organization_id,name,allowed_origins,default_owner_id)
      values ($1,'Fixture intake',array['https://falcon.example'],$2) returning public_key`,
          [f.falcon, f.foreign_owner],
        )
      ).rows[0].public_key;
      await db.query("set local role service_role");
      await db.query("select set_config('request.jwt.claims','{\"role\":\"service_role\"}',true)");
      const captured = (
        await db.query("select public.capture_web_form_lead($1,'https://falcon.example',$2::jsonb) as result", [
          intake,
          JSON.stringify({ full_name: "Synthetic visitor", email: "visitor@example.test" }),
        ])
      ).rows[0].result.lead_id;
      await db.query("reset role");
      expect((await db.query("select owner_id from public.leads where id=$1", [captured])).rows[0].owner_id).toBe(
        f.foreign_owner,
      );
    } finally {
      await db.query("rollback").catch(() => {});
      db.release();
      await pool.end();
    }
  });
});
