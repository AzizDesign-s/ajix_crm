import { afterAll, describe, expect, it } from "vitest";
import { closePool, expectDbError, orgId, TEST_DATABASE_URL, userId, withSetup } from "./db-helpers";
const target = TEST_DATABASE_URL ? new URL(TEST_DATABASE_URL) : null;
afterAll(closePool);
describe.skipIf(
  !target ||
    target.hostname !== "127.0.0.1" ||
    target.port !== "55422" ||
    target.pathname !== "/postgres" ||
    Boolean(target.search),
)("isolated meeting schedule", () => {
  it("changes only a timed meeting, rejects stale write, preserves participants and rejects unrelated own scope", async () => {
    const [org, owner, sara, rahul] = await Promise.all([
      orgId("falcon-interiors"),
      userId("owner@falcon.dev"),
      userId("sara@falcon.dev"),
      userId("rahul@falcon.dev"),
    ]);
    let meeting = "";
    await withSetup(
      async (db) => {
        meeting = (
          await db.query(
            "insert into activities(organization_id,type,subject,owner_id,start_at,end_at,updated_at) values($1,'meeting','QA rollback schedule',$2,'2026-12-26T07:00:00Z','2026-12-26T08:00:00Z',now()-interval '1 minute') returning id",
            [org, owner],
          )
        ).rows[0].id;
      },
      { email: "owner@falcon.dev", aal: "aal2" },
      async (db) => {
        const call = async (
          op: string,
          expected: string | null = null,
          start: string | null = null,
          end: string | null = null,
        ) =>
          (
            await db.query("select public.workspace_meeting_schedule($1,$2,$3,$4,$5,$6) d", [
              org,
              meeting,
              op,
              expected,
              start,
              end,
            ])
          ).rows[0].d;
        const initial = await call("read");
        expect(initial).toMatchObject({ status: "loaded", editable: true });
        expect(await call("reschedule", initial.updated_at, "2026-12-26T10:00:00Z", "2026-12-26T09:00:00Z")).toEqual({
          status: "invalid",
        });
        expect(
          (await db.query("select public.workspace_meeting_participants($1,$2,'add',$3) d", [org, meeting, sara]))
            .rows[0].d.status,
        ).toBe("saved");
        expect(await call("reschedule", initial.updated_at, "2026-12-26T09:00:00Z", "2026-12-26T10:00:00Z")).toEqual({
          status: "saved",
        });
        const changed = await call("read");
        expect(new Date(changed.start_at).toISOString()).toBe("2026-12-26T09:00:00.000Z");
        expect(await call("cancel", initial.updated_at)).toEqual({ status: "stale" });
        expect(
          (await db.query("select public.workspace_meeting_participants($1,$2,'list') d", [org, meeting])).rows[0].d
            .rows,
        ).toEqual([{ id: sara, name: expect.any(String) }]);
        expect(await call("cancel", changed.updated_at)).toEqual({ status: "saved" });
        expect(await call("read")).toMatchObject({ status: "loaded", editable: false });
        await db.query("select set_config('request.jwt.claims',$1,true)", [
          JSON.stringify({ sub: rahul, role: "authenticated", aal: "aal2" }),
        ]);
        await expectDbError(
          db,
          "select public.workspace_meeting_schedule($1,$2,'read')",
          [org, meeting],
          /permission/i,
        );
      },
    );
  });
});
