import { afterAll, describe, expect, it } from "vitest";
import { closePool, expectDbError, getPool, orgId, TEST_DATABASE_URL, userId, withSetup } from "./db-helpers";
const url = TEST_DATABASE_URL ? new URL(TEST_DATABASE_URL) : null;
const enabled = url?.hostname === "127.0.0.1" && url.pathname === "/ajix_overdue_schedule_qa" && !url.search;
afterAll(closePool);

describe.skipIf(!enabled)("limited overdue-task schedule", () => {
  it("activates only an exact rule with MFA, emits to self once, and fails closed on runtime revocation", async () => {
    const [org, other, actor, foreign] = await Promise.all([
      orgId("falcon-interiors"),
      orgId("oasis-realty"),
      userId("owner@falcon.dev"),
      userId("owner@oasis.dev"),
    ]);
    let workflow = "",
      provider = "",
      activity = "";
    await withSetup(
      async (db) => {
        await db.query(
          "create table if not exists auth.mfa_factors(id uuid primary key,user_id uuid not null,status text not null)",
        );
        await db.query("insert into auth.mfa_factors(id,user_id,status) values(gen_random_uuid(),$1,'verified')", [
          actor,
        ]);
        for (const type of ["notify", "send_email"]) {
          const id = (
            await db.query(
              "insert into public.automation_workflows(organization_id,name,trigger_event,conditions,actions,is_active,max_runs_per_hour) values($1,'Scheduled QA','task.overdue',$2,$3,false,1) returning id",
              [
                org,
                JSON.stringify([{ field: "priority", operator: "eq", value: "urgent" }]),
                JSON.stringify([{ type, title: "Never copy this", recipient: foreign }]),
              ],
            )
          ).rows[0].id;
          if (type === "notify") workflow = id;
          else provider = id;
        }
        for (const [tenant, owner, priority, type, hours] of [
          [org, actor, "urgent", "task", -40000],
          [org, actor, "medium", "task", -40001],
          [org, actor, "urgent", "meeting", -40002],
          [org, actor, "urgent", "task", 4],
          [other, foreign, "urgent", "task", -40003],
          [org, foreign, "urgent", "task", -40004],
        ]) {
          const id = (
            await db.query(
              "insert into public.activities(organization_id,owner_id,priority,type,subject,due_at) values($1,$2,$3,$4,'Synthetic scheduled own task',now()+($5::int*interval '1 hour')) returning id",
              [tenant, owner, priority, type, hours],
            )
          ).rows[0].id;
          if (!activity) activity = id;
        }
      },
      { email: "owner@falcon.dev", aal: "aal2" },
      async (db) => {
        const control = "select public.workspace_overdue_notice_schedule($1,$2,$3,$4) as v";
        const call = async (enable: boolean | null, id = workflow, v = 1) =>
          (await db.query(control, [org, id, v, enable])).rows[0].v;
        const emit = async () => {
          await db.query("reset role");
          await db.query("set local role service_role");
          const res = await db.query("select public.run_workspace_overdue_notice_schedules() as n");
          await db.query("reset role");
          return res.rows[0].n;
        };
        const setDue = async (minutes = 1) => {
          await db.query("reset role");
          await db.query(
            "update private.workspace_overdue_notice_schedules set next_at=now()-($2::int*interval '1 minute') where organization_id=$1",
            [org, minutes],
          );
        };
        expect(await call(true)).toEqual({ status: "unsupported" });
        for (const id of [workflow, provider])
          await db.query("select public.workspace_workflow_schedule_draft($1,$2,'daily','09:00',null)", [org, id]);
        expect(await call(true, provider)).toEqual({ status: "unsupported" });
        expect(await call(true, workflow, 2)).toEqual({ status: "unsupported" });
        await expectDbError(db, control, [other, workflow, 1, true], /permission|forbid/i);
        await expectDbError(db, "select public.run_workspace_overdue_notice_schedules()", [], /permission|forbid/i);
        expect(await call(null)).toEqual({ status: "off" });
        expect(await call(true)).toMatchObject({ status: "active", next_at: expect.any(String) });
        expect(await emit()).toBe(0);
        await setDue(31);
        expect(await emit()).toBe(0);
        await setDue();
        expect(await emit()).toBe(1);
        expect(await emit()).toBe(0);
        const sent = (
          await db.query(
            "select user_id,title,data->>'activity_id' activity_id from public.notifications where organization_id=$1 and type='automation.scheduled_overdue_task'",
            [org],
          )
        ).rows;
        expect(sent).toEqual([
          { user_id: actor, title: "Overdue task in your scheduled reminder", activity_id: activity },
        ]);
        expect(
          (await db.query("select id from public.automation_executions where workflow_id=$1", [workflow])).rowCount,
        ).toBe(0);
        await db.query("set local role authenticated");
        expect(await call(false)).toEqual({ status: "off" });
        expect(await call(true)).toMatchObject({ status: "active" });
        await setDue();
        for (const revoke of [
          "update public.organization_roles r set is_superuser=false from public.organization_memberships m where m.organization_id=$1 and m.user_id=(select actor_id from private.workspace_overdue_notice_schedules where organization_id=$1) and r.organization_id=m.organization_id and r.id=m.role_id",
          "update public.organization_module_activations set is_active=false where organization_id=$1 and module_key='automation'",
          "update public.subscriptions set status='suspended' where organization_id=$1",
        ]) {
          await db.query("savepoint revoke_case");
          expect((await db.query(revoke, [org])).rowCount).toBeGreaterThan(0);
          expect(await emit()).toBe(0);
          expect(
            (
              await db.query(
                "select organization_id from private.workspace_overdue_notice_schedules where organization_id=$1",
                [org],
              )
            ).rowCount,
          ).toBe(0);
          await db.query("rollback to revoke_case");
          await db.query("release revoke_case");
        }

        await db.query("delete from auth.mfa_factors where user_id=$1", [actor]);
        expect(await emit()).toBe(0);
        expect(
          (
            await db.query(
              "select organization_id from private.workspace_overdue_notice_schedules where organization_id=$1",
              [org],
            )
          ).rowCount,
        ).toBe(0);
      },
    );
  });

  it("does not emit while a concurrent transaction can change the authorizing workspace", async () => {
    const [org, actor] = await Promise.all([orgId("falcon-interiors"), userId("owner@falcon.dev")]);
    let workflow = "",
      factor = "";
    await withSetup(
      async (db) => {
        await db.query(
          "create table if not exists auth.mfa_factors(id uuid primary key,user_id uuid not null,status text not null)",
        );
        factor = (
          await db.query(
            "insert into auth.mfa_factors(id,user_id,status) values(gen_random_uuid(),$1,'verified') returning id",
            [actor],
          )
        ).rows[0].id;
        workflow = (
          await db.query(
            "insert into public.automation_workflows(organization_id,name,trigger_event,actions,is_active) values($1,'Scheduled lock QA','task.overdue','[{\"type\":\"notify\"}]',false) returning id",
            [org],
          )
        ).rows[0].id;
        await db.query(
          "insert into private.workspace_workflow_schedule_drafts values($1,$2,1,'daily',null,'09:00',(select timezone from public.organizations where id=$1),'task.overdue','[]','[{\"type\":\"notify\"}]',200,$3,now())",
          [org, workflow, actor],
        );
        await db.query(
          "insert into private.workspace_overdue_notice_schedules values($1,$2,1,$3,$4,now()-interval '1 minute',now()+interval '1 day')",
          [org, workflow, actor, factor],
        );
      },
      { email: "owner@falcon.dev", aal: "aal2" },
      async (db) => {
        const lock = await getPool().connect();
        try {
          // Existing foreign key holds KEY SHARE; NO KEY UPDATE can still acquire
          // the workspace row, but is incompatible with the worker's strong lock.
          await lock.query("begin");
          await lock.query("select id from public.organizations where id=$1 for no key update", [org]);
          await db.query("set local role service_role");
          expect((await db.query("select public.run_workspace_overdue_notice_schedules() as n")).rows[0].n).toBe(0);
          await db.query("reset role");
          expect(
            (
              await db.query(
                "select organization_id from private.workspace_overdue_notice_occurrences where organization_id=$1",
                [org],
              )
            ).rowCount,
          ).toBe(0);
        } finally {
          await lock.query("rollback").catch(() => null);
          lock.release();
        }
      },
    );
  });
});
