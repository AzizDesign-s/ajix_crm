import { afterAll, describe, expect, it } from "vitest";
import { closePool, expectDbError, getPool, orgId, TEST_DATABASE_URL, userId, withSetup } from "./db-helpers";

const local = TEST_DATABASE_URL ? new URL(TEST_DATABASE_URL) : null;
const allow = local?.hostname === "127.0.0.1" && local.pathname === "/ajix_upcoming_delivery_qa" && !local.search;
afterAll(closePool);

describe.skipIf(!allow)("personal upcoming-activity delivery preferences", () => {
  it("defaults on, serializes pending opt-outs, protects other users/workspaces, restores delivery without duplicates", async () => {
    const [org, other, actor, outsider] = await Promise.all([
      orgId("falcon-interiors"),
      orgId("oasis-realty"),
      userId("owner@falcon.dev"),
      userId("owner@oasis.dev"),
    ]);
    let activity = "";
    const sql = "select public.workspace_upcoming_activity_preference($1,$2) as enabled";
    await withSetup(
      async (db) => {
        activity = (
          await db.query(
            "insert into public.activities(organization_id,owner_id,type,subject,start_at) values($1,$2,'meeting','Upcoming delivery QA',now()+interval '15 minutes') returning id",
            [org, actor],
          )
        ).rows[0].id;
      },
      { email: "owner@falcon.dev", aal: "aal2" },
      async (db) => {
        const preference = async (workspace: string, on: boolean | null) =>
          (await db.query(sql, [workspace, on])).rows[0].enabled;
        const notices = async () =>
          (
            await db.query(
              "select id from public.notifications where organization_id=$1 and user_id=$2 and type='activity.upcoming' and data->>'activity_id'=$3",
              [org, actor, activity],
            )
          ).rowCount;
        const emit = async () => {
          await db.query("reset role");
          await db.query("set local role service_role");
          await db.query("select public.emit_workspace_upcoming_activity_notices(100)");
          await db.query("reset role");
        };
        expect(await preference(org, null)).toBe(true);
        await expectDbError(db, sql, [other, false], /permission|forbid/i);
        await expectDbError(
          db,
          "select * from private.workspace_upcoming_activity_preferences",
          [],
          /permission|forbid/i,
        );
        await expectDbError(
          db,
          "select public.emit_workspace_upcoming_activity_notices(100)",
          [],
          /permission|forbid/i,
        );
        const toggle = await getPool().connect();
        try {
          await toggle.query("begin");
          await toggle.query("set local role authenticated");
          await toggle.query("select set_config('request.jwt.claims',$1,true)", [
            JSON.stringify({ sub: actor, role: "authenticated", aal: "aal2" }),
          ]);
          expect((await toggle.query(sql, [org, false])).rows[0].enabled).toBe(false);
          await emit();
          expect(await notices()).toBe(0);
        } finally {
          await toggle.query("rollback").catch(() => null);
          toggle.release();
        }
        await db.query("set local role authenticated");
        expect(await preference(org, false)).toBe(false);
        await emit();
        expect(await notices()).toBe(0);
        await db.query("set local role authenticated");
        expect(await preference(org, true)).toBe(true);
        await emit();
        await emit();
        expect(await notices()).toBe(1);
        await db.query("set local role authenticated");
        expect(await preference(org, false)).toBe(false);
        await emit();
        expect(await notices()).toBe(1);
        await db.query("set local role authenticated");
        await db.query("select set_config('request.jwt.claims',$1,true)", [
          JSON.stringify({ sub: outsider, role: "authenticated", aal: "aal2" }),
        ]);
        expect(await preference(other, null)).toBe(true);
        await expectDbError(db, sql, [org, true], /permission|forbid/i);
      },
    );
  });
});
