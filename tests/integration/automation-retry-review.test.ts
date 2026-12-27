import { afterAll, describe, expect, it } from "vitest";
import { closePool, expectDbError, orgId, TEST_DATABASE_URL, withSetup } from "./db-helpers";

const url = TEST_DATABASE_URL ? new URL(TEST_DATABASE_URL) : null;
const enabled = url?.hostname === "127.0.0.1" && url.pathname === "/ajix_retry_snapshot_reconciled_qa" && !url.search;
afterAll(closePool);
describe.skipIf(!enabled)("read-only automation retry diagnostics", () => {
  it("refuses unsafe cases and does not mutate execution state or initiate work", async () => {
    const [org, other] = await Promise.all([orgId("falcon-interiors"), orgId("oasis-realty")]);
    const ids = new Map<string, string>();
    await withSetup(
      async (db) => {
        const samples = [
          { key: "retry_safety_unverified", type: "notify", attempts: 1, active: true, trigger: "lead.created" },
          { key: "missing_snapshot", type: "notify", attempts: 1, active: true, trigger: "lead.created" },
          { key: "external_or_unknown", type: "send_email", attempts: 1, active: true, trigger: "lead.created" },
          { key: "attempts_exhausted", type: "notify", attempts: 3, active: true, trigger: "lead.created" },
          { key: "rule_disabled", type: "notify", attempts: 1, active: false, trigger: "lead.created" },
          { key: "rule_changed", type: "notify", attempts: 1, active: true, trigger: "lead.created" },
        ];
        const lead = (await db.query("select id from public.leads where organization_id=$1 limit 1", [org])).rows[0].id;
        for (const sample of samples) {
          const workflow = (
            await db.query(
              "insert into public.automation_workflows(organization_id,name,trigger_event,actions,is_active) values($1,$2,$3,$4,$5) returning id",
              [org, sample.key, sample.trigger, JSON.stringify([{ type: sample.type }]), sample.active],
            )
          ).rows[0].id;
          const id = (
            await db.query(
              "insert into public.automation_executions(organization_id,workflow_id,trigger_event,entity_type,entity_id,status,attempts,finished_at) values($1,$2,'lead.created','lead',$3,'failed',$4,now()) returning id",
              [org, workflow, lead, sample.attempts],
            )
          ).rows[0].id;
          if (sample.key === "missing_snapshot") {
            await db.query("delete from private.automation_execution_rule_snapshots where execution_id=$1", [id]);
          } else if (sample.key === "rule_changed") {
            await db.query("update public.automation_workflows set conditions=$1 where id=$2", [
              JSON.stringify([{ field: "priority", operator: "eq", value: "high" }]),
              workflow,
            ]);
          }
          ids.set(sample.key, id);
        }
      },
      { email: "owner@falcon.dev" },
      async (db) => {
        const rpc = "select public.preview_workspace_automation_retry($1,$2) state";
        for (const [expected, id] of ids) expect((await db.query(rpc, [org, id])).rows[0].state).toBe(expected);
        await expectDbError(db, rpc, [other, ids.get("missing_snapshot")], /permission|forbid/i);
        await db.query("reset role");
        expect(
          (
            await db.query("select distinct status from public.automation_executions where id=any($1::uuid[])", [
              [...ids.values()],
            ])
          ).rows,
        ).toEqual([{ status: "failed" }]);
      },
    );
  });
});
