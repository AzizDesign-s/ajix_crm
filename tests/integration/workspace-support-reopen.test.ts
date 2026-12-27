import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { closePool, expectDbError, orgId, TEST_DATABASE_URL, userId, withSetup } from "./db-helpers";
const url = TEST_DATABASE_URL ? new URL(TEST_DATABASE_URL) : null;
const enabled = Boolean(
  url && url.hostname === "127.0.0.1" && !url.search && url.pathname === "/ajix_workspace_support_reopen_qa",
);
afterAll(closePool);
describe.skipIf(!enabled)("explicit workspace support reopening", () => {
  it("keeps customer actions in the selected tenant and preserves public/internal and first-response boundaries", async () => {
    const org = await orgId("falcon-interiors"),
      other = await orgId("oasis-realty"),
      owner = await userId("owner@falcon.dev"),
      creator = await userId("sara@falcon.dev"),
      coworker = await userId("rahul@falcon.dev"),
      peer = await userId("owner@oasis.dev"),
      staff = await userId("admin@ajix.dev");
    let closed = "",
      resolved = "";
    await withSetup(
      async (db) => {
        const insert = async (status: string) =>
          (
            await db.query(
              "insert into public.support_tickets(ticket_number,organization_id,subject,status,created_by,resolved_at,first_staff_public_reply_at) values($1,$2,'Synthetic support request',$3,$4,now(),now()) returning id",
              ["SYN-" + randomUUID(), org, status, creator],
            )
          ).rows[0].id;
        closed = await insert("closed");
        resolved = await insert("resolved");
        await db.query(
          "insert into public.support_messages(ticket_id,author_id,body,is_internal) values($1,$2,'Synthetic internal note',true)",
          [closed, staff],
        );
      },
      { email: "sara@falcon.dev", aal: "aal1" },
      async (db) => {
        const actor = async (id: string) => {
          await db.query("set local role authenticated");
          await db.query("select set_config('request.jwt.claims',$1,true)", [
            JSON.stringify({ sub: id, role: "authenticated", aal: "aal1" }),
          ]);
        };
        const reopen = "select public.reopen_workspace_support_ticket($1,$2,$3) v";
        const reply = "select public.reply_workspace_support_ticket($1,$2,$3)";
        const oldReply = "select public.reply_support_ticket($1,$2,false)";
        const snapshot = async (id: string) =>
          (
            await db.query(
              "select status,updated_at::text,resolved_at,response_tracking_started_at,first_staff_public_reply_at from public.support_tickets where id=$1",
              [id],
            )
          ).rows[0];
        const before = await snapshot(closed);
        const resolvedBefore = await snapshot(resolved);
        await expectDbError(db, reply, [org, closed, "Synthetic reply"], /reopen/i);
        await expectDbError(db, oldReply, [resolved, "Synthetic reply"], /reopen/i);
        expect(await snapshot(resolved)).toEqual(resolvedBefore);
        await expectDbError(db, reopen, [other, closed, before.updated_at], /permission|denied|forbidden/i);
        await actor(coworker);
        await expectDbError(db, reopen, [org, closed, before.updated_at], /permission|denied|forbidden/i);
        await actor(peer);
        await expectDbError(db, reply, [org, closed, "Synthetic reply"], /permission|denied|forbidden/i);
        await actor(creator);
        expect((await db.query(reopen, [org, closed, "2000-01-01T00:00:00Z"])).rows[0].v).toBe("conflict");
        expect((await db.query(reopen, [org, closed, before.updated_at])).rows[0].v).toBe("reopened");
        expect(await snapshot(closed)).toMatchObject({
          status: "open",
          resolved_at: null,
          first_staff_public_reply_at: before.first_staff_public_reply_at,
          response_tracking_started_at: before.response_tracking_started_at,
        });
        expect((await db.query(reopen, [org, closed, before.updated_at])).rows[0].v).toBe("conflict");
        const count = async () =>
          (await db.query("select count(*)::int n from public.support_messages where ticket_id=$1", [closed])).rows[0]
            .n;
        expect(await count()).toBe(0);
        await db.query(reply, [org, closed, "Synthetic public reply"]);
        expect(await count()).toBe(1);
        await actor(owner);
        expect((await db.query(reopen, [org, resolved, resolvedBefore.updated_at])).rows[0].v).toBe("reopened");
        await db.query("reset role");
        const rows = (
          await db.query(
            "select changes from public.audit_logs where organization_id=$1 and action='support_ticket.reopened' and entity_id in ($2,$3)",
            [org, closed, resolved],
          )
        ).rows;
        expect(rows.map((r) => r.changes.previous_status).sort()).toEqual(["closed", "resolved"]);
        expect(
          (await db.query("select count(*)::int n from public.support_messages where ticket_id=$1", [closed])).rows[0]
            .n,
        ).toBe(2);
      },
    );
  });
});
