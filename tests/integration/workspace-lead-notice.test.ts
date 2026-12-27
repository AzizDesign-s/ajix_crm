import { afterAll, describe, expect, it } from "vitest";
import { closePool, expectDbError, getPool, orgId, TEST_DATABASE_URL, userId, withSetup } from "./db-helpers";

const url = TEST_DATABASE_URL ? new URL(TEST_DATABASE_URL) : null;
afterAll(closePool);
describe.skipIf(
  url?.hostname !== "127.0.0.1" ||
    !["/ajix_lead_notice_qa", "/ajix_generic_authority_qa", "/ajix_generic_lead_tag_qa"].includes(url.pathname) ||
    !!url.search,
)("isolated assignment notices", () => {
  it("handles actual assignment transitions, refuses stale and revoked authority, and never calls other actions", async () => {
    const [org, other, actor] = await Promise.all([
      orgId("falcon-interiors"),
      orgId("oasis-realty"),
      userId("owner@falcon.dev"),
    ]);
    let lead = "",
      rule = "",
      competing = "";
    await withSetup(
      async (db) => {
        await db.query(
          "create table if not exists auth.mfa_factors(id uuid primary key,user_id uuid not null,status text not null)",
        );
        await db.query("insert into auth.mfa_factors(id,user_id,status) values(gen_random_uuid(),$1,'verified')", [
          actor,
        ]);
        lead = (
          await db.query(
            "select id from public.leads where organization_id=$1 and deleted_at is null and archived_at is null and converted_at is null order by id limit 1",
            [org],
          )
        ).rows[0].id;
        for (const active of [false, true]) {
          const id = (
            await db.query(
              'insert into public.automation_workflows(organization_id,name,trigger_event,actions,is_active,max_runs_per_hour) values($1,\'Assignment notice QA\',\'lead.assigned\',\'[{"type":"notify","title":"Private authored copy"}]\',$2,2) returning id',
              [org, active],
            )
          ).rows[0].id;
          if (active) competing = id;
          else rule = id;
        }
      },
      { email: "owner@falcon.dev", aal: "aal2" },
      async (db) => {
        const sql = "select public.workspace_lead_notice_plan($1,$2,$3) as v";
        const enable = async (on: boolean | null) => (await db.query(sql, [org, rule, on])).rows[0].v;
        const assign = async (owner: string | null) =>
          db.query("update public.leads set owner_id=$2 where organization_id=$1 and id=$3", [org, owner, lead]);
        const run = "select public.run_workspace_lead_notice_events() as n";
        const worker = async () => {
          await db.query("set local role service_role");
          const out = await db.query(run);
          await db.query("reset role");
          return out.rows[0].n;
        };
        expect(await enable(true)).toEqual({ status: "unsupported" });
        await expectDbError(db, sql, [other, rule, true], /permission|forbid/i);
        await expectDbError(db, run, [], /permission|forbid/i);
        await db.query("reset role");
        await db.query("update public.automation_workflows set is_active=false where id=$1", [competing]);
        await assign(null);
        await assign(actor);
        expect(await worker()).toBe(0);
        await db.query("set local role authenticated");
        expect(await enable(null)).toEqual({ status: "off" });
        expect(await enable(true)).toMatchObject({ status: "enabled" });
        await db.query("reset role");
        await assign(null);
        await assign(actor);
        await assign(null);
        expect(await worker()).toBe(0);
        await assign(actor);
        expect(await worker()).toBe(1);
        expect(await worker()).toBe(0);
        expect(
          (
            await db.query(
              "select user_id,title,link from public.notifications where organization_id=$1 and type='automation.personal_lead_assignment'",
              [org],
            )
          ).rows,
        ).toEqual([{ user_id: actor, title: "A lead was assigned to you", link: `/app/leads/${lead}` }]);
        expect(
          (await db.query("select id from public.automation_executions where workflow_id=$1", [rule])).rowCount,
        ).toBe(0);
        for (const [stmt, param] of [
          [
            'update public.automation_workflows set actions=\'[{"type":"notify","title":"changed"}]\' where id=$1',
            rule,
          ],
          [
            "update public.organization_module_activations set is_active=false where organization_id=$1 and module_key='leads'",
            org,
          ],
          ["update public.subscriptions set status='suspended' where organization_id=$1", org],
          ["delete from auth.mfa_factors where user_id=$1", actor],
        ] as const) {
          await db.query("savepoint revoke_case");
          await assign(null);
          await assign(actor);
          expect((await db.query(stmt, [param])).rowCount).toBeGreaterThan(0);
          expect(await worker()).toBe(0);
          expect(
            (await db.query("select id from private.workspace_lead_notice_plans where organization_id=$1", [org]))
              .rowCount,
          ).toBe(0);
          await db.query("rollback to revoke_case");
          await db.query("release revoke_case");
        }
        await db.query("set local role authenticated");
        expect(await enable(false)).toEqual({ status: "off" });
      },
    );
  });

  it("does not consume an event while its lead is concurrently locked", async () => {
    const [org, actor] = await Promise.all([orgId("falcon-interiors"), userId("owner@falcon.dev")]);
    let lead = "";
    await withSetup(
      async (db) => {
        await db.query(
          "create table if not exists auth.mfa_factors(id uuid primary key,user_id uuid not null,status text not null)",
        );
        const factor = (
          await db.query(
            "insert into auth.mfa_factors(id,user_id,status) values(gen_random_uuid(),$1,'verified') returning id",
            [actor],
          )
        ).rows[0].id;
        lead = (
          await db.query(
            "select id from public.leads where organization_id=$1 and owner_id is distinct from $2 and deleted_at is null and archived_at is null and converted_at is null order by id limit 1",
            [org, actor],
          )
        ).rows[0].id;
        const rule = (
          await db.query(
            "insert into public.automation_workflows(organization_id,name,trigger_event,actions,is_active) values($1,'Assignment concurrency QA','lead.assigned','[{\"type\":\"notify\"}]',false) returning id",
            [org],
          )
        ).rows[0].id;
        const plan = (
          await db.query(
            "insert into private.workspace_lead_notice_plans(organization_id,workflow_id,actor_id,factor_id,conditions,actions,max_runs_per_hour,expires_at) select $1,id,$3,$4,conditions,actions,max_runs_per_hour,now()+interval '1 day' from public.automation_workflows where id=$2 returning id",
            [org, rule, actor, factor],
          )
        ).rows[0].id;
        await db.query(
          "insert into private.workspace_lead_notice_events(organization_id,plan_id,lead_id) values($1,$2,$3)",
          [org, plan, lead],
        );
      },
      { email: "owner@falcon.dev", aal: "aal2" },
      async (db) => {
        const lock = await getPool().connect();
        try {
          await lock.query("begin");
          await lock.query("select id from public.leads where id=$1 for no key update", [lead]);
          await db.query("set local role service_role");
          const sql = "select public.run_workspace_lead_notice_events() as n";
          expect((await db.query(sql)).rows[0].n).toBe(0);
          await db.query("reset role");
          expect(
            (await db.query("select outcome from private.workspace_lead_notice_events where lead_id=$1", [lead]))
              .rows[0].outcome,
          ).toBeNull();
          await lock.query("rollback");
          await db.query("set local role service_role");
          expect((await db.query(sql)).rows[0].n).toBe(0);
          expect((await db.query(sql)).rows[0].n).toBe(0);
        } finally {
          await lock.query("rollback").catch(() => null);
          lock.release();
        }
      },
    );
  });
});
