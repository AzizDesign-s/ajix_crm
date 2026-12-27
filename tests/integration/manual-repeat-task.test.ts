import { afterAll, describe, expect, it } from "vitest";
import { closePool, expectDbError, orgId, TEST_DATABASE_URL, userId, withSetup } from "./db-helpers";

const url = TEST_DATABASE_URL ? new URL(TEST_DATABASE_URL) : null;
const enabled = Boolean(url?.hostname === "127.0.0.1" && url.pathname === "/ajix_manual_repeat_qa" && !url.search);
afterAll(closePool);

describe.skipIf(!enabled)("manual personal task repeat", () => {
  it("requires the owner, scoped workspace, and a completed standalone task, and creates only one copy", async () => {
    const [org, other, actor, colleague] = await Promise.all([
      orgId("falcon-interiors"),
      orgId("oasis-realty"),
      userId("owner@falcon.dev"),
      userId("sara@falcon.dev"),
    ]);
    let id: "" | string = "",
      open: "" | string = "",
      notMine: "" | string = "",
      linked: "" | string = "";
    await withSetup(
      async (db) => {
        const fixture = async (owner: string, status: string, lead: string | null = null) =>
          (
            await db.query(
              "insert into public.activities(organization_id,type,subject,status,owner_id,lead_id) values($1,'task','Manual repeat QA',$2,$3,$4) returning id",
              [org, status, owner, lead],
            )
          ).rows[0].id;
        id = await fixture(actor, "completed");
        open = await fixture(actor, "open");
        notMine = await fixture(colleague, "completed");
        const lead = (await db.query("select id from public.leads where organization_id=$1 limit 1", [org])).rows[0].id;
        linked = await fixture(actor, "completed", lead);
      },
      { email: "owner@falcon.dev" },
      async (db) => {
        const rpc = "select public.workspace_repeat_task($1,$2,$3) as result";
        const due = new Date(Date.now() + 7 * 86400000).toISOString();
        for (const scope of [
          [other, id],
          [org, notMine],
          [org, open],
          [org, linked],
        ]) {
          await expectDbError(db, rpc, [...scope, due], /permission|forbid/i);
        }
        await expectDbError(db, rpc, [org, id, "2000-01-01T00:00:00Z"], /invalid repeat due date/i);
        expect((await db.query(rpc, [org, id, due])).rows[0].result).toBe("created");
        expect((await db.query(rpc, [org, id, due])).rows[0].result).toBe("already_created");
        await db.query("reset role");
        const { rows } = await db.query(
          "select a.status,a.recurrence,a.owner_id,a.due_at from private.workspace_task_repeats r join public.activities a on a.id=r.next_id where r.original_id=$1",
          [id],
        );
        expect(rows).toHaveLength(1);
        expect(rows[0]).toMatchObject({ status: "open", recurrence: null, owner_id: actor, due_at: new Date(due) });
        expect((await db.query("select status from public.activities where id=$1", [id])).rows[0].status).toBe(
          "completed",
        );
      },
    );
  });
});
