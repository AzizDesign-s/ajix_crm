import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { closePool, expectDbError, orgId, TEST_DATABASE_URL, withSetup } from "./db-helpers";

const url = TEST_DATABASE_URL ? new URL(TEST_DATABASE_URL) : null;
const enabled = Boolean(
  url && url.pathname === "/ajix_automation_history_qa" && url.hostname === "127.0.0.1" && !url.search,
);
afterAll(closePool);

describe.skipIf(!enabled)("workspace automation history without default table privileges", () => {
  it("filters before pagination, projects safe worker facts and rejects other workspaces and roles", async () => {
    const org = await orgId("falcon-interiors"),
      foreign = await orgId("oasis-realty");
    const flow = randomUUID(),
      otherFlow = randomUUID();
    await withSetup(
      async (db) => {
        await db.query(
          "insert into public.organization_module_entitlements(organization_id,module_key,grant_type) values($1,'automation','grant') on conflict(organization_id,module_key) do update set grant_type='grant',expires_at=null",
          [org],
        );
        await db.query(
          "insert into public.organization_module_activations(organization_id,module_key,is_active) values($1,'automation',true) on conflict(organization_id,module_key) do update set is_active=true",
          [org],
        );
        await db.query(
          "insert into public.automation_workflows(id,organization_id,name,trigger_event,actions) values($1,$2,'Fixture % Launch','lead.created',$5::jsonb),($3,$4,'Fixture % Launch','lead.created',$5::jsonb)",
          [flow, org, otherFlow, foreign, JSON.stringify([{ type: "notify", title: "Never delivered" }])],
        );
        for (const [tenant, w, status, at] of [
          [org, flow, "failed", "2025-10-06"],
          [org, flow, "succeeded", "2025-10-08"],
          [org, flow, "failed", "2025-10-07"],
          [foreign, otherFlow, "failed", "2025-10-10"],
        ]) {
          await db.query(
            "insert into public.automation_executions(organization_id,workflow_id,trigger_event,entity_type,entity_id,status,attempts,created_at,finished_at,error,result) values($1,$2,'lead.created','lead',gen_random_uuid(),$3,1,$4::timestamptz,$4::timestamptz,'synthetic-private-error',$5::jsonb)",
            [tenant, w, status, at, JSON.stringify({ private: "unprojected" })],
          );
        }
      },
      { email: "owner@falcon.dev" },
      async (db) => {
        const query = "select public.workspace_automation_run_history($1,$2,$3,$4,1) as history";
        const first = (await db.query(query, [org, "failed", "% launch", 0])).rows[0].history;
        const second = (await db.query(query, [org, "failed", "% launch", 1])).rows[0].history;
        expect(first).toMatchObject({
          total: 2,
          page: 1,
          rows: [{ workflow_name: "Fixture % Launch", status: "failed", attempts: 1 }],
        });
        expect(second).toMatchObject({ total: 2, page: 2 });
        expect(first.rows[0].created_at > second.rows[0].created_at).toBe(true);
        for (const field of ["error", "result", "entity_id", "organization_id"])
          expect(first.rows[0]).not.toHaveProperty(field);
        expect((await db.query("select name from public.automation_workflows where id=$1", [flow])).rows).toEqual([
          { name: "Fixture % Launch" },
        ]);
        await expectDbError(db, "select error from public.automation_executions", [], /permission/i);
        await expectDbError(
          db,
          "update public.automation_workflows set is_active=true where id=$1",
          [flow],
          /permission/i,
        );
        await expectDbError(db, query, [foreign, null, null, 0], /permission/i);
        await expectDbError(db, query, [org, "unsupported", null, 0], /invalid execution state/i);
      },
    );
    await withSetup(
      async () => {},
      { email: "sara@falcon.dev" },
      async (db) => {
        await expectDbError(db, "select public.workspace_automation_run_history($1)", [org], /permission/i);
      },
    );
  });
});
