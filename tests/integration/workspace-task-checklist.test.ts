import { Pool } from "pg";
import { describe, expect, it } from "vitest";

const port = Number(process.env.AJIX_TASK_CHECKLIST_TEST_PORT);
const suite = Number.isInteger(port) && port > 0 && port <= 65535 ? describe : describe.skip;
suite("workspace task checklist", () => {
  it("checks tenant and parent scopes, persists real changes and follows task reassignment", async () => {
    const pool = new Pool({
      host: "127.0.0.1",
      port,
      database: "ajix_task_checklist_qa",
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
    (select id from public.organizations where slug='falcon-interiors') as foreign_org
    from public.organizations o where o.slug='oasis-realty'`)
      ).rows[0];
      const role = (
        await db.query(
          "insert into public.organization_roles(organization_id,key,name,rank) values($1,'qa_checks','QA tasks',5) returning id",
          [f.org],
        )
      ).rows[0].id;
      await db.query(
        "insert into public.role_permissions(organization_id,role_id,permission_key,scope) select $1,$2,k,'own'::public.record_scope from unnest(array['activities.read','activities.update']) as k",
        [f.org, role],
      );
      await db.query("update public.organization_memberships set role_id=$1 where organization_id=$2 and user_id=$3", [
        role,
        f.org,
        f.actor,
      ]);
      const task = (
        await db.query(
          "insert into public.activities(organization_id,owner_id,type,subject) values($1,$2,'task','Synthetic task') returning id",
          [f.org, f.actor],
        )
      ).rows[0].id;
      const other = (
        await db.query(
          "insert into public.activities(organization_id,owner_id,type,subject) values($1,$2,'task','Other task') returning id",
          [f.org, f.actor],
        )
      ).rows[0].id;
      const meeting = (
        await db.query(
          "insert into public.activities(organization_id,owner_id,type,subject) values($1,$2,'meeting','Synthetic meeting') returning id",
          [f.org, f.actor],
        )
      ).rows[0].id;
      const act = async (sub: string) => {
        await db.query("set local role authenticated");
        await db.query("select set_config('request.jwt.claims',$1,true)", [
          JSON.stringify({ sub, role: "authenticated", aal: "aal2" }),
        ]);
      };
      const denied = async (fn: () => Promise<unknown>, code: string) => {
        await db.query("savepoint rejected");
        try {
          await expect(fn()).rejects.toMatchObject({ code });
        } finally {
          await db.query("rollback to rejected");
          await db.query("release savepoint rejected");
        }
      };
      const get = async (org: string, id: string) =>
        (await db.query("select public.read_workspace_task_checklist($1,$2) as result", [org, id])).rows[0].result;
      const update = async (id: string, item: string | null, label: string | null, completed: boolean | null) =>
        (
          await db.query("select public.update_workspace_task_checklist($1,$2,$3,$4,$5) as item", [
            f.org,
            id,
            item,
            label,
            completed,
          ])
        ).rows[0].item;
      await act(f.actor);
      await denied(() => get(f.foreign_org, task), "42501");
      await denied(() => get(f.org, meeting), "42501");
      await denied(() => db.query("select * from private.workspace_task_checklist_items"), "42501");
      expect(await get(f.org, task)).toEqual({ editable: true, items: [] });
      const item = await update(task, null, "First synthetic step", null);
      await denied(() => update(other, item, null, true), "42501");
      await update(task, item, null, true);
      expect(await get(f.org, task)).toEqual({
        editable: true,
        items: [{ id: item, label: "First synthetic step", completed: true }],
      });
      await db.query("reset role");
      expect((await db.query("select status from public.activities where id=$1", [task])).rows[0].status).toBe("open");
      await db.query("update public.activities set owner_id=$1 where id=$2", [f.owner, task]);
      await act(f.actor);
      await denied(() => get(f.org, task), "42501");
      await act(f.owner);
      await update(task, item, null, false);
      expect((await get(f.org, task)).items[0].completed).toBe(false);
      await db.query("reset role");
      await db.query("update public.activities set status='completed' where id=$1", [task]);
      await act(f.owner);
      expect((await get(f.org, task)).editable).toBe(false);
      await denied(() => update(task, item, null, true), "42501");
      await db.query("reset role");
      const audit = await db.query(
        "select count(*)::int as n from public.audit_logs where organization_id=$1 and entity_id=$2 and action like 'task.checklist_item_%'",
        [f.org, task],
      );
      expect(audit.rows[0].n).toBe(3);
    } finally {
      await db.query("rollback").catch(() => {});
      db.release();
      await pool.end();
    }
  });
});
