import type { PoolClient } from "pg";
import { afterAll, describe, expect, it } from "vitest";
import { closePool, expectDbError, orgId, TEST_DATABASE_URL, userId, withSetup } from "./db-helpers";

afterAll(closePool);
const become = async (db: PoolClient, sub: string) => {
  await db.query("set local role authenticated");
  await db.query("select set_config('request.jwt.claims',$1,true)", [
    JSON.stringify({ sub, role: "authenticated", aal: "aal2" }),
  ]);
};

describe.skipIf(!TEST_DATABASE_URL)("support reply notices", () => {
  it("tells only the person who opened the ticket and never exposes internal notes or staff names", async () => {
    const org = await orgId("falcon-interiors");
    const [staff, owner, sara, rahul, outsider] = (await Promise.all(
      ["admin@ajix.dev", "owner@falcon.dev", "sara@falcon.dev", "rahul@falcon.dev", "owner@oasis.dev"].map(userId),
    )) as [string, string, string, string, string];
    let ticket = "";
    await withSetup(
      async (db) => {
        ticket = (
          await db.query(
            "insert into public.support_tickets(organization_id,ticket_number,subject,created_by) values($1,'QA-NOTICE-1','Synthetic',$2) returning id",
            [org, sara],
          )
        ).rows[0].id;
      },
      { email: "sara@falcon.dev", aal: "aal2" },
      async (db) => {
        const link = "/app/support?ticket=" + ticket;
        const mine = async (who: string) => {
          await become(db, who);
          return (
            await db.query("select type from public.notifications where user_id=$1 and link=$2 order by type", [
              who,
              link,
            ])
          ).rows.map((row) => row.type);
        };
        const staffMessages = async () =>
          (await db.query("select public.workspace_ticket_staff_messages($1,$2) v", [org, ticket])).rows[0].v;
        await become(db, sara);
        await db.query("select public.reply_workspace_support_ticket($1,$2,'My own message')", [org, ticket]);
        expect(await mine(sara)).toEqual([]);

        await become(db, staff);
        await db.query("select public.reply_support_ticket($1,'Private note',true)", [ticket]);
        expect(await mine(sara)).toEqual([]);
        await become(db, staff);
        await db.query("select public.reply_support_ticket($1,'Public answer',false)", [ticket]);
        expect(await mine(sara)).toEqual(["support.reply"]);
        expect(await staffMessages()).toHaveLength(1);

        await become(db, owner);
        await db.query("select public.reply_workspace_support_ticket($1,$2,'From the administrator')", [org, ticket]);
        expect(await staffMessages()).toHaveLength(1);
        expect(await mine(sara)).toEqual(["support.reply", "support.reply"]);

        await become(db, staff);
        await db.query("update public.support_tickets set status='resolved',resolved_at=now() where id=$1", [ticket]);
        await db.query("update public.support_tickets set status='closed' where id=$1", [ticket]);
        expect(await mine(sara)).toEqual(["support.reply", "support.reply", "support.resolved"]);
        expect(await mine(owner)).toEqual([]);

        for (const who of [rahul, outsider]) {
          await become(db, who);
          await expectDbError(
            db,
            "select public.workspace_ticket_staff_messages($1,$2)",
            [org, ticket],
            /permission|denied|forbidden/i,
          );
        }
      },
    );
  });
});
