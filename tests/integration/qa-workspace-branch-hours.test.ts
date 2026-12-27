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
)("isolated branch hours", () => {
  it("persists exact branch-local schedule, inheritance, stale rejection and current authorization", async () => {
    const [org, other, staff] = await Promise.all([
      orgId("falcon-interiors"),
      orgId("oasis-realty"),
      userId("rahul@falcon.dev"),
    ]);
    await withSetup(
      async () => {},
      { email: "owner@falcon.dev", aal: "aal2" },
      async (db) => {
        const id = (
          await db.query(
            "select public.save_workspace_branch($1,null,'QA-HOURS','QA branch hours','', 'Asia/Kolkata',null) id",
            [org],
          )
        ).rows[0].id;
        const read = async () =>
          (
            await db.query(
              "select timezone,business_hours,updated_at::text stamp from workspace_branches where id=$1 and organization_id=$2",
              [id, org],
            )
          ).rows[0];
        const query = "select public.workspace_branch_save_hours($1,$2,$3,$4,$5,$6) v";
        const save = async (stamp: string, days: number[] | null, start: string | null, end: string | null) =>
          (await db.query(query, [org, id, stamp, days, start, end])).rows[0].v;
        const original = await read();
        expect(original.timezone).toBe("Asia/Kolkata");
        expect(original.business_hours).toBeNull();
        expect(await save(original.stamp, [1, 1], "09:00", "18:00")).toEqual({ status: "invalid" });
        expect(await save(original.stamp, [1], "18:00", "09:00")).toEqual({ status: "invalid" });
        expect(await save(original.stamp, [5, 0], "08:30", "17:45")).toEqual({ status: "saved" });
        expect((await read()).business_hours).toEqual({ days: [0, 5], start: "08:30", end: "17:45" });
        expect(await save("2000-01-01T00:00:00Z", null, null, null)).toEqual({ status: "stale" });
        await expectDbError(db, query, [other, id, (await read()).stamp, null, null, null], /forbidden|permission/i);
        expect(await save((await read()).stamp, null, null, null)).toEqual({ status: "saved" });
        expect((await read()).business_hours).toBeNull();
        await db.query("select set_config('request.jwt.claims',$1,true)", [
          JSON.stringify({ sub: staff, role: "authenticated", aal: "aal1" }),
        ]);
        await expectDbError(db, query, [org, id, original.stamp, [1], "09:00", "18:00"], /forbidden|permission/i);
      },
    );
  });
});
