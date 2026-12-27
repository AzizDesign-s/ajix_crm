import { afterAll, describe, expect, it } from "vitest";
import { closePool, getPool, orgId, TEST_DATABASE_URL, userId } from "./db-helpers";

const suite = TEST_DATABASE_URL ? describe : describe.skip;
afterAll(closePool);

suite("fail-closed workflow conditions", () => {
  it("rejects missing comparison operands and keeps valid and explicit empty checks", async () => {
    const call = "select private.automation_condition_matches($1::jsonb,$2::jsonb) as matched";
    const match = async (entity: object, operator: string, value?: string) =>
      (await getPool().query(call, [JSON.stringify(entity), JSON.stringify({ field: "score", operator, value })]))
        .rows[0].matched;
    for (const op of ["eq", "neq", "gt", "gte", "lt", "lte"]) {
      expect(await match({}, op, "12")).toBe(false);
      expect(await match({ score: null }, op, "12")).toBe(false);
      expect(await match({ score: 12 }, op)).toBe(false);
    }
    expect(await match({ score: 12 }, "eq", "12")).toBe(true);
    expect(await match({ score: 12 }, "gte", "12")).toBe(true);
    expect(await match({ score: 11 }, "neq", "12")).toBe(true);
    expect(await match({}, "is_empty")).toBe(true);
    expect(await match({ score: 12 }, "is_not_empty")).toBe(true);
    expect(await match({}, "is_not_empty")).toBe(false);
  });

  it("skips the write for an absent comparison operand and still runs an authorized no-condition rule", async () => {
    const url = new URL(TEST_DATABASE_URL!);
    if (
      !["127.0.0.1", "[::1]", "localhost"].includes(url.hostname) ||
      !/\/(ajix_.*qa|ajix_test|test_.+)$/.test(url.pathname)
    )
      return;
    const org = await orgId("falcon-interiors");
    const actor = await userId("owner@falcon.dev");
    const db = await getPool().connect();
    try {
      await db.query("begin");
      // Only our synthetic rules enter this worker invocation. All changes roll back.
      await db.query("update public.automation_workflows set is_active=false");
      await db.query(
        "create table if not exists auth.mfa_factors(id uuid primary key,user_id uuid not null,status text not null)",
      );
      await db.query("insert into auth.mfa_factors(id,user_id,status) values(gen_random_uuid(),$1,'verified')", [
        actor,
      ]);
      const lead = (
        await db.query(
          "insert into public.leads(organization_id,first_name,status_id,owner_id) select $1,'Synthetic priority QA',id,$2 from public.lead_statuses where organization_id=$1 and category='open' limit 1 returning id,priority",
          [org, actor],
        )
      ).rows[0];
      async function run(conditions: object[], priority: string) {
        await db.query("set local role authenticated");
        await db.query("select set_config('request.jwt.claims',$1,true)", [
          JSON.stringify({ sub: actor, role: "authenticated", aal: "aal2" }),
        ]);
        const workflow = (
          await db.query(
            "insert into public.automation_workflows(organization_id,name,trigger_event,conditions,actions,is_active) values($1,'Rollback QA','lead.created',$2,$3,true) returning id",
            [
              org,
              JSON.stringify(conditions),
              JSON.stringify([{ type: "update_field", field: "priority", value: priority }]),
            ],
          )
        ).rows[0].id;
        await db.query("reset role");
        await db.query("select set_config('request.jwt.claims','{}',true)");
        await db.query(
          "insert into public.automation_executions(organization_id,workflow_id,trigger_event,entity_type,entity_id) values($1,$2,'lead.created','lead',$3)",
          [org, workflow, lead.id],
        );
        await db.query("select public.process_automation(500)");
        return (
          await db.query("select status,error from public.automation_executions where workflow_id=$1", [workflow])
        ).rows[0];
      }
      const target = lead.priority === "high" ? "low" : "high";
      expect(await run([{ field: "priority", operator: "neq" }], target)).toMatchObject({
        status: "skipped",
        error: "Conditions not met",
      });
      expect((await db.query("select priority from public.leads where id=$1", [lead.id])).rows[0].priority).toBe(
        lead.priority,
      );
      expect(await run([], target)).toMatchObject({ status: "succeeded" });
      expect((await db.query("select priority from public.leads where id=$1", [lead.id])).rows[0].priority).toBe(
        target,
      );
    } finally {
      await db.query("rollback");
      db.release();
    }
  });
});
