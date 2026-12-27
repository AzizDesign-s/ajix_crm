import { afterAll, describe, expect, it } from "vitest";
import { closePool, expectDbError, orgId, TEST_DATABASE_URL, userId, withSetup } from "./db-helpers";
const loc = TEST_DATABASE_URL ? new URL(TEST_DATABASE_URL) : null;
const enabled = loc?.hostname === "127.0.0.1" && loc.pathname === "/ajix_upcoming_activity_qa" && !loc.search;
afterAll(closePool);
describe.skipIf(!enabled)("upcoming assigned activity notices", () => {
  it("delivers only fresh timed owned activities in-app, with durable dedupe and role isolation", async () => {
    const [org, actor, outsider] = await Promise.all([
      orgId("falcon-interiors"),
      userId("owner@falcon.dev"),
      userId("owner@oasis.dev"),
    ]);
    const ids: string[] = [];
    const run = "select public.emit_workspace_upcoming_activity_notices(100)";
    await withSetup(
      async (db) => {
        await db.query("update public.profiles set locale='ar' where id=$1", [actor]);
        for (const [type, owner, status, start, due, allDay] of [
          ["meeting", actor, "open", 15, null, false],
          ["follow_up", actor, "in_progress", null, 20, false],
          ["meeting", actor, "open", 31, null, false],
          ["meeting", actor, "open", -1, null, false],
          ["meeting", actor, "cancelled", 12, null, false],
          ["meeting", actor, "open", 18, null, true],
          ["meeting", outsider, "open", 19, null, false],
          ["task", actor, "open", 12, null, false],
        ]) {
          ids.push(
            (
              await db.query(
                "insert into public.activities(organization_id, owner_id, type, subject,status,start_at,due_at,all_day) values($1,$2,$3,'Reminder QA private subject',$4,now()+($5::int*interval '1 minute'),now()+($6::int*interval '1 minute'),$7) returning id",
                [org, owner, type, status, start, due, allDay],
              )
            ).rows[0].id,
          );
        }
      },
      { email: "owner@falcon.dev", aal: "aal2" },
      async (db) => {
        await expectDbError(db, run, [], /permission|forbid/i);
        await db.query("reset role");
        await db.query("set local role service_role");
        await db.query(run);
        await db.query(run);
        await db.query("reset role");
        const notices = async () =>
          (
            await db.query(
              "select data->>'activity_id' as id,user_id,type,title,link from public.notifications where organization_id=$1 and data->>'activity_id'=any($2::text[]) order by title",
              [org, ids],
            )
          ).rows;
        expect(await notices()).toEqual(
          expect.arrayContaining([
            {
              id: ids[0],
              user_id: actor,
              type: "activity.upcoming",
              title: "اجتماع قريب",
              link: `/app/activities/${ids[0]}`,
            },
            {
              id: ids[1],
              user_id: actor,
              type: "activity.upcoming",
              title: "متابعة قريبة",
              link: `/app/activities/${ids[1]}`,
            },
          ]),
        );
        expect(await notices()).toHaveLength(2);
        await db.query("update public.activities set start_at=now()+interval '25 minutes' where id=$1", [ids[0]]);
        await db.query("set local role service_role");
        await db.query(run);
        await db.query(run);
        await db.query("reset role");
        expect(await notices()).toHaveLength(3);
      },
    );
  });
});
