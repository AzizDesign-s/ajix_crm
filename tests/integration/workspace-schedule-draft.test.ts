import { afterAll, describe, expect, it } from "vitest";
import { closePool, expectDbError, getPool, orgId, TEST_DATABASE_URL, userId, withSetup } from "./db-helpers";
const loc = TEST_DATABASE_URL ? new URL(TEST_DATABASE_URL) : null;
const enabled = loc?.hostname === "127.0.0.1" && loc.pathname === "/ajix_workspace_schedule_draft_qa" && !loc.search;
afterAll(closePool);

describe.skipIf(!enabled)("workspace workflow timing drafts", () => {
  it("uses actual local daily/weekly candidate times and skips nonexistent DST times", async () => {
    const db = getPool();
    const next = async (cadence: string, weekday: number | null, time: string) => {
      return (
        await db.query(
          "select private.workspace_next_schedule_time('America/New_York',$1,$2,$3,'2026-03-08T05:00:00Z') as at",
          [cadence, weekday, time],
        )
      ).rows[0].at.toISOString();
    };
    expect(await next("daily", null, "02:30")).toBe("2026-03-09T06:30:00.000Z");
    expect(await next("weekly", 7, "02:30")).toBe("2026-03-15T06:30:00.000Z");
  });

  it("pins an authorized draft without queueing work and rejects provider actions, other tenants and AAL1", async () => {
    const [org, other, actor] = await Promise.all([
      orgId("falcon-interiors"),
      orgId("oasis-realty"),
      userId("owner@falcon.dev"),
    ]);
    let id = "",
      external = "";
    await withSetup(
      async (db) => {
        async function fixture(type: string) {
          return (
            await db.query(
              "insert into public.automation_workflows(organization_id,name,trigger_event,actions,is_active) values($1,'Schedule QA','lead.created',$2,false) returning id",
              [org, JSON.stringify([{ type }])],
            )
          ).rows[0].id;
        }
        id = await fixture("notify");
        external = await fixture("send_email");
      },
      { email: "owner@falcon.dev", aal: "aal2" },
      async (db) => {
        const sql = "select public.workspace_workflow_schedule_draft($1,$2,$3,$4,$5) state";
        const run = async (workflow: string, cadence: string | null = null) =>
          (await db.query(sql, [org, workflow, cadence, cadence ? "09:00" : null, null])).rows[0].state;
        expect(await run(id)).toEqual({ status: "empty" });
        expect(await run(external, "daily")).toEqual({ status: "unsupported" });
        await expectDbError(db, sql, [other, id, "daily", "09:00", null], /permission|forbid/i);
        expect(await run(id, "daily")).toMatchObject({
          status: "draft",
          revision: 1,
          next_candidate: expect.any(String),
        });
        expect(await run(id, "daily")).toMatchObject({ status: "draft", revision: 2 });
        expect(await run(id)).toMatchObject({ status: "draft", revision: 2 });
        await db.query("reset role");
        expect(
          (await db.query("select id from public.automation_executions where workflow_id=$1", [id])).rowCount,
        ).toBe(0);
        expect(
          (await db.query("select is_active from public.automation_workflows where id=$1", [id])).rows[0].is_active,
        ).toBe(false);
        await db.query("update public.automation_workflows set actions=$2 where id=$1", [
          id,
          JSON.stringify([{ type: "add_tag" }]),
        ]);
        await db.query("set local role authenticated");
        expect(await run(id)).toEqual({ status: "changed" });
        await db.query("select set_config('request.jwt.claims',$1,true)", [
          JSON.stringify({ sub: actor, role: "authenticated", aal: "aal1" }),
        ]);
        await expectDbError(db, sql, [org, id, "daily", "09:00", null], /permission|forbid/i);
      },
    );
  });
});
