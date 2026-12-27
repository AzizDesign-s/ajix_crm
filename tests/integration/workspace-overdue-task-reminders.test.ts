import { afterAll, describe, expect, it } from "vitest";
import { closePool, expectDbError, getPool, orgId, TEST_DATABASE_URL, userId } from "./db-helpers";

const url = TEST_DATABASE_URL ? new URL(TEST_DATABASE_URL) : null;
const enabled = url?.hostname === "127.0.0.1" && url.pathname === "/ajix_task_reminders_qa" && !url.search;
afterAll(closePool);

describe.skipIf(!enabled)("scoped in-app overdue task reminders", () => {
  it("emits one optional notice to the eligible current assignee and never emits for other or inactive work", async () => {
    const [org, owner, member] = await Promise.all([
      orgId("falcon-interiors"),
      userId("owner@falcon.dev"),
      userId("sara@falcon.dev"),
    ]);
    const db = await getPool().connect();
    try {
      await db.query("begin");
      await db.query("update public.profiles set locale='ar' where id=$1", [owner]);
      const stamp = new Date(Date.now() - 3600000).toISOString();
      const fixture = async (subject: string, type: string, status: string, assignee: string, due = stamp) => {
        return (
          await db.query(
            "insert into public.activities(organization_id,type,subject,status,owner_id,due_at) values($1,$2,$3,$4,$5,$6) returning id",
            [org, type, subject, status, assignee, due],
          )
        ).rows[0].id;
      };
      const yes = await fixture("QA eligible", "task", "open", owner);
      const noMeeting = await fixture("QA not task", "meeting", "open", owner);
      const noDone = await fixture("QA completed", "task", "completed", owner);
      const noFuture = await fixture("QA future", "task", "open", owner, new Date(Date.now() + 3600000).toISOString());
      const noOffboarded = await fixture("QA inactive", "task", "open", member);
      await db.query(
        "update public.organization_memberships set status='deactivated' where organization_id=$1 and user_id=$2",
        [org, member],
      );
      const legacy = await fixture("QA already noticed", "task", "open", owner);
      await db.query(
        "insert into public.notifications(organization_id,user_id,type,title,data) values($1,$2,'task.overdue','legacy',jsonb_build_object('activity_id',$3::text))",
        [org, owner, legacy],
      );
      const run = () => db.query("select private.emit_workspace_overdue_task_notices(200)");
      await run();
      await run();
      const rows = (
        await db.query(
          "select user_id,title,data from public.notifications where organization_id=$1 and type='task.overdue' and data->>'activity_id'=any($2::text[]) and data ? 'due_at'",
          [org, [yes, noMeeting, noDone, noFuture, noOffboarded, legacy]],
        )
      ).rows;
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({ user_id: owner, title: "مهمة متأخرة: QA eligible", data: { activity_id: yes } });
      await db.query("update public.activities set due_at=$2 where id=$1", [
        yes,
        new Date(Date.now() - 7200000).toISOString(),
      ]);
      await run();
      expect(
        (
          await db.query("select count(*)::int n from private.workspace_task_reminder_ledger where activity_id=$1", [
            yes,
          ])
        ).rows[0].n,
      ).toBe(2);
      const noSubscription = await fixture("QA inactive subscription", "task", "open", owner);
      await db.query(
        "update public.subscriptions set status='suspended' where organization_id=$1 and status='active'",
        [org],
      );
      await run();
      expect(
        (await db.query("select 1 from private.workspace_task_reminder_ledger where activity_id=$1", [noSubscription]))
          .rowCount,
      ).toBe(0);
      await db.query("set local role authenticated");
      await expectDbError(db, "select private.emit_workspace_overdue_task_notices(200)", [], /permission/i);
    } finally {
      await db.query("rollback");
      db.release();
    }
  });
});
