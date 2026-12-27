import { afterAll, describe, expect, it } from "vitest";
import { closePool, expectDbError, getPool, orgId, TEST_DATABASE_URL, userId } from "./db-helpers";

const url = TEST_DATABASE_URL ? new URL(TEST_DATABASE_URL) : null;
const enabled =
  url?.hostname === "127.0.0.1" &&
  [
    "/ajix_rule_snapshot_qa",
    "/ajix_retry_snapshot_reconciled_qa",
    "/ajix_generic_authority_qa",
    "/ajix_generic_lead_tag_qa",
  ].includes(url.pathname) &&
  !url.search;
afterAll(closePool);

describe.skipIf(!enabled)("immutable automation rule snapshots", () => {
  it("pins exact new definitions, does not replay failures, and skips drift or legacy rows before any action", async () => {
    const [org, actor] = await Promise.all([orgId("falcon-interiors"), userId("owner@falcon.dev")]);
    const db = await getPool().connect();
    try {
      await db.query("begin");
      await db.query("update public.automation_workflows set is_active=false");
      const lead = (await db.query("select id,priority from public.leads where organization_id=$1 limit 1", [org]))
        .rows[0];
      const conditions = [{ field: "priority", operator: "eq", value: lead.priority }];
      const actions = [{ type: "update_field", field: "priority", value: lead.priority === "low" ? "high" : "low" }];
      const w = (
        await db.query(
          "insert into public.automation_workflows(organization_id,name,trigger_event,conditions,actions,is_active) values($1,'Snapshot QA','lead.created',$2,$3,true) returning id",
          [org, JSON.stringify(conditions), JSON.stringify(actions)],
        )
      ).rows[0].id;
      async function queue(status: string, attempts: number) {
        return (
          await db.query(
            "insert into public.automation_executions(organization_id,workflow_id,trigger_event,entity_type,entity_id,status,attempts,finished_at) values($1,$2,'lead.created','lead',$3,$4,$5,now()-interval '1 hour') returning id",
            [org, w, lead.id, status, attempts],
          )
        ).rows[0].id;
      }
      const drift = await queue("queued", 0),
        legacy = await queue("queued", 0),
        failed = await queue("failed", 1);
      // Simulate a pre-migration row in the local fixture only; no backfill.
      await db.query("delete from private.automation_execution_rule_snapshots where execution_id=$1", [legacy]);
      await db.query("update public.automation_workflows set actions=$1 where id=$2", [
        JSON.stringify([{ type: "send_email" }]),
        w,
      ]);
      const snapshot = (
        await db.query(
          "select conditions,actions from private.automation_execution_rule_snapshots where execution_id=$1",
          [drift],
        )
      ).rows[0];
      expect(snapshot).toEqual({ conditions, actions });
      await db.query("select public.process_automation(500)");
      const { rows } = await db.query(
        "select id,status,error,attempts from public.automation_executions where id=any($1::uuid[])",
        [[drift, legacy, failed]],
      );
      const keyed = new Map(rows.map((row) => [row.id, row]));
      expect(keyed.get(drift)).toMatchObject({ status: "skipped", error: "Workflow changed or module unavailable" });
      expect(keyed.get(legacy)).toMatchObject({ status: "skipped", error: "No immutable rule snapshot" });
      expect(keyed.get(failed)).toMatchObject({ status: "failed", attempts: 1 });
      expect((await db.query("select priority from public.leads where id=$1", [lead.id])).rows[0].priority).toBe(
        lead.priority,
      );
      await db.query("set local role authenticated");
      await db.query("select set_config('request.jwt.claims',$1,true)", [
        JSON.stringify({ sub: actor, role: "authenticated", aal: "aal1" }),
      ]);
      const history = (
        await db.query("select public.workspace_automation_run_history($1,null,'Snapshot QA',0,25) response", [org])
      ).rows[0].response.rows;
      expect(history.find((row: { id: string }) => row.id === drift)).toMatchObject({ has_rule_snapshot: true });
      expect(history.find((row: { id: string }) => row.id === legacy)).toMatchObject({ has_rule_snapshot: false });
      expect(history[0]).not.toHaveProperty("actions");
      await expectDbError(db, "select * from private.automation_execution_rule_snapshots", [], /permission/i);
    } finally {
      await db.query("rollback");
      db.release();
    }
  });
});
