import { afterAll, describe, it, expect } from "vitest";
import { closePool, expectDbError, getPool, orgId, userId, TEST_DATABASE_URL, withSetup } from "./db-helpers";

const url = TEST_DATABASE_URL ? new URL(TEST_DATABASE_URL) : null;
const enabled = url?.hostname === "127.0.0.1" && url.pathname === "/ajix_subtasks_qa" && !url.search;
afterAll(closePool);

describe.skipIf(!enabled)("private workspace task relationships", () => {
  it("requires both records to be visible, prevents multiple parents and second levels, and preserves tasks when unlinking", async () => {
    const [org, other, actor, otherActor] = await Promise.all([
      orgId("falcon-interiors"),
      orgId("oasis-realty"),
      userId("owner@falcon.dev"),
      userId("owner@oasis.dev"),
    ]);
    const ids: string[] = [];
    const sql = "select public.workspace_task_subtasks($1,$2,$3,$4,$5) as v";
    await withSetup(
      async (db) => {
        for (const [tenant, owner, type, status] of [
          [org, actor, "task", "open"],
          [org, actor, "task", "open"],
          [org, actor, "task", "open"],
          [other, otherActor, "task", "open"],
          [org, actor, "meeting", "open"],
          [org, actor, "task", "completed"],
        ])
          ids.push(
            (
              await db.query(
                "insert into public.activities(organization_id,owner_id,type,subject,status) values($1,$2,$3,'Subtask visible candidate QA',$4) returning id",
                [tenant, owner, type, status],
              )
            ).rows[0].id,
          );
      },
      { email: "owner@falcon.dev", aal: "aal2" },
      async (db) => {
        const [parent, child, third, foreign, meeting, closed] = ids;
        if (!parent || !child || !third || !foreign || !meeting || !closed) throw new Error("Missing task fixtures");
        const run = async (task: string, op: string, target: string | null = null, search: string | null = null) =>
          (await db.query(sql, [org, task, op, target, search])).rows[0].v;
        expect(await run(parent, "search", null, "visible candidate")).toMatchObject({
          status: "matches",
          rows: expect.arrayContaining([{ id: child, subject: "Subtask visible candidate QA" }]),
        });
        await expectDbError(db, sql, [org, parent, "link", foreign, null], /permission|forbid/i);
        await expectDbError(db, sql, [org, parent, "link", meeting, null], /permission|forbid/i);
        await expectDbError(db, sql, [org, parent, "link", closed, null], /permission|forbid/i);
        expect(await run(parent, "link", parent)).toEqual({ status: "invalid" });
        expect(await run(parent, "link", child)).toEqual({ status: "saved" });
        expect(await run(parent, "link", child)).toEqual({ status: "saved" });
        expect(await run(child, "link", parent)).toEqual({ status: "conflict" });
        expect(await run(third, "link", child)).toEqual({ status: "conflict" });
        expect(await run(child, "link", third)).toEqual({ status: "conflict" });
        expect(await run(third, "link", parent)).toEqual({ status: "conflict" });
        expect(await run(parent, "list")).toEqual({
          status: "listed",
          can_edit: true,
          rows: [{ id: child, subject: "Subtask visible candidate QA", removable: true }],
        });
        expect(await run(parent, "unlink", child)).toEqual({ status: "saved" });
        expect(await run(parent, "list")).toEqual({ status: "listed", can_edit: true, rows: [] });
        expect((await db.query("select status,owner_id from public.activities where id=$1", [child])).rows[0]).toEqual({
          status: "open",
          owner_id: actor,
        });
        await db.query("select set_config('request.jwt.claims',$1,true)", [
          JSON.stringify({ sub: otherActor, role: "authenticated", aal: "aal2" }),
        ]);
        await expectDbError(db, sql, [org, parent, "list", null, null], /permission|forbid/i);
      },
    );
  });

  it("serializes simultaneous disjoint links at the same workspace fence", async () => {
    const org = await orgId("falcon-interiors"),
      actor = await userId("owner@falcon.dev");
    const tasks = (
      await getPool().query(
        "select id from public.activities where organization_id=$1 and type='task' and status in ('open','in_progress') and deleted_at is null order by id limit 4",
        [org],
      )
    ).rows;
    expect(tasks.length).toBe(4);
    const a = await getPool().connect(),
      b = await getPool().connect();
    try {
      for (const db of [a, b]) {
        await db.query("begin");
        await db.query("set local lock_timeout='250ms'");
        await db.query("set local role authenticated");
        await db.query("select set_config('request.jwt.claims',$1,true)", [
          JSON.stringify({ sub: actor, role: "authenticated", aal: "aal2" }),
        ]);
      }
      const sql = "select public.workspace_task_subtasks($1,$2,'link',$3,null) as v";
      expect((await a.query(sql, [org, tasks[0].id, tasks[1].id])).rows[0].v).toEqual({ status: "saved" });
      await expectDbError(b, sql, [org, tasks[2].id, tasks[3].id], /lock timeout/i);
      await a.query("rollback");
      expect((await b.query(sql, [org, tasks[2].id, tasks[3].id])).rows[0].v).toEqual({ status: "saved" });
    } finally {
      await a.query("rollback").catch(() => null);
      a.release();
      await b.query("rollback").catch(() => null);
      b.release();
    }
  });
});
