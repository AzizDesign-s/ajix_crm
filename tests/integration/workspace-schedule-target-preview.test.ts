import { afterAll, describe, expect, it } from "vitest";
import { closePool, expectDbError, orgId, TEST_DATABASE_URL, userId, withSetup } from "./db-helpers";

const loc = TEST_DATABASE_URL ? new URL(TEST_DATABASE_URL) : null;
const enabled = loc?.hostname === "127.0.0.1" && loc.pathname === "/ajix_schedule_targets_qa" && !loc.search;
afterAll(closePool);

describe.skipIf(!enabled)("saved workflow target sample", () => {
  it("samples only authorized own overdue tasks against pinned conditions and never queues", async () => {
    const [org, other, actor, otherActor] = await Promise.all([
      orgId("falcon-interiors"),
      orgId("oasis-realty"),
      userId("owner@falcon.dev"),
      userId("owner@oasis.dev"),
    ]);
    const preview = "select public.preview_workspace_schedule_targets($1,$2,$3) as v";
    let rule = "",
      eventRule = "",
      match = "";
    await withSetup(
      async (db) => {
        for (const trigger of ["task.overdue", "lead.created"]) {
          const id = (
            await db.query(
              "insert into public.automation_workflows(organization_id,name,trigger_event,conditions,actions,is_active) values($1,'Target sample QA',$2,$3,$4,false) returning id",
              [
                org,
                trigger,
                JSON.stringify([{ field: "priority", operator: "eq", value: "urgent" }]),
                JSON.stringify([{ type: "notify" }]),
              ],
            )
          ).rows[0].id;
          if (trigger === "task.overdue") rule = id;
          else eventRule = id;
        }
        for (const [tenant, owner, type, priority, status, hours] of [
          [org, actor, "task", "urgent", "open", -24000],
          [org, actor, "task", "medium", "open", -24000],
          [org, actor, "call", "urgent", "open", -24000],
          [org, actor, "task", "urgent", "completed", -24000],
          [org, actor, "task", "urgent", "open", 24000],
          [other, otherActor, "task", "urgent", "open", -24000],
        ]) {
          const id = (
            await db.query(
              "insert into public.activities(organization_id,owner_id,type,subject,priority,status,due_at) values($1,$2,$3,'Schedule Target QA',$4,$5,now()+($6::int * interval '1 hour')) returning id",
              [tenant, owner, type, priority, status, hours],
            )
          ).rows[0].id;
          if (!match) match = id;
        }
      },
      { email: "owner@falcon.dev", aal: "aal2" },
      async (db) => {
        const run = async (id = rule, revision = 1) => (await db.query(preview, [org, id, revision])).rows[0].v;
        expect(await run()).toEqual({ status: "changed" });
        for (const id of [rule, eventRule])
          await db.query("select public.workspace_workflow_schedule_draft($1,$2,'daily','09:00',null)", [org, id]);
        const result = await run();
        expect(result.status).toBe("preview");
        expect(result.targets.filter((task: { subject: string }) => task.subject === "Schedule Target QA")).toEqual([
          { id: match, subject: "Schedule Target QA", due_at: expect.any(String) },
        ]);
        expect(await run(eventRule)).toEqual({ status: "unsupported" });
        expect(await run(rule, 2)).toEqual({ status: "changed" });
        await expectDbError(db, preview, [other, rule, 1], /permission|forbid/i);
        await db.query("reset role");
        expect(
          (await db.query("select id from public.automation_executions where workflow_id=$1", [rule])).rowCount,
        ).toBe(0);
        await db.query('update public.automation_workflows set actions=\'[{"type":"send_email"}]\' where id=$1', [
          rule,
        ]);
        await db.query("set local role authenticated");
        expect(await run()).toEqual({ status: "changed" });
        await db.query("select set_config('request.jwt.claims',$1,true)", [
          JSON.stringify({ sub: actor, role: "authenticated", aal: "aal1" }),
        ]);
        await expectDbError(db, preview, [org, rule, 1], /permission|forbid/i);
      },
    );
  });
});
