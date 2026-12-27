import { afterAll, describe, expect, it } from "vitest";
import { closePool, expectDbError, orgId, TEST_DATABASE_URL, userId, withSetup } from "./db-helpers";

const url = TEST_DATABASE_URL ? new URL(TEST_DATABASE_URL) : null;
const enabled =
  process.env.AJIX_DISPOSABLE_CUSTOM_SAVED_REPORT === "1" &&
  url?.hostname === "127.0.0.1" &&
  url.port === "55439" &&
  url.pathname === "/ajix_custom_saved_report_qa" &&
  !url.search;
afterAll(closePool);

describe.skipIf(!enabled)("custom workspace report definitions", () => {
  it("preserves legacy readers, shares the ten-item limit, and isolates tenant/account", async () => {
    const org = await orgId("falcon-interiors");
    const other = await orgId("oasis-realty");
    const employee = await userId("sara@falcon.dev");
    const owner = await userId("owner@falcon.dev");
    await withSetup(
      async (db) => {
        await db.query(
          `update public.organization_memberships a set role_id=b.role_id
          from public.organization_memberships b
          where a.organization_id=$1 and a.user_id=$2 and b.organization_id=$1 and b.user_id=$3`,
          [org, employee, owner],
        );
      },
      { email: "owner@falcon.dev" },
      async (db) => {
        const load = "select * from public.workspace_saved_report_definitions($1)";
        const save = "select public.workspace_save_custom_report($1,$2,$3,$4,$5)";
        const rolling = "select public.workspace_save_report($1,$2,$3,$4)";
        const remove = "select public.workspace_delete_saved_report($1,$2)";
        const switchTo = (user: string) =>
          db.query("select set_config('request.jwt.claims',$1,true)", [
            JSON.stringify({ sub: user, role: "authenticated", aal: "aal1" }),
          ]);
        await db.query(rolling, [org, "Pipeline", "pipeline", 30]);
        await db.query(save, [org, "Won last year", "won_lost", "2025-01-01", "2025-12-31"]);
        const saved = (await db.query(load, [org])).rows;
        expect(saved).toHaveLength(2);
        const custom = saved.find((row) => row.name === "Won last year");
        expect(custom).toMatchObject({ report_kind: "won_lost", range_days: null });
        expect(custom?.range_start).toBeTruthy();
        expect(custom?.range_end).toBeTruthy();
        expect((await db.query("select * from public.workspace_saved_reports($1)", [org])).rows).toMatchObject([
          { name: "Pipeline", range_days: 30 },
        ]);
        await expectDbError(
          db,
          save,
          [org, "More than a year", "won_lost", "2025-01-01", "2026-01-01"],
          /invalid report date/i,
        );
        await expectDbError(db, save, [org, "Reverse", "won_lost", "2025-12-31", "2025-01-01"], /invalid report date/i);
        await expectDbError(
          db,
          save,
          [org, "Snapshot", "pipeline", "2025-01-01", "2025-12-31"],
          /invalid report date/i,
        );
        await expectDbError(db, load, [other], /permission/i);
        await expectDbError(db, save, [other, "Foreign", "won_lost", "2025-01-01", "2025-12-31"], /permission/i);
        await switchTo(employee);
        expect((await db.query(load, [org])).rows).toEqual([]);
        await db.query(remove, [org, custom?.id]);
        await switchTo(owner);
        expect((await db.query(load, [org])).rows).toHaveLength(2);
        for (let i = 0; i < 8; i++) await db.query(rolling, [org, "Rolling " + i, "activities", 7]);
        await expectDbError(db, save, [org, "No space", "activities", "2025-01-01", "2025-01-01"], /limit reached/i);
        await expectDbError(db, rolling, [org, "No space", "activities", 7], /limit reached/i);
        await db.query(remove, [org, custom?.id]);
        const remaining = (await db.query(load, [org])).rows;
        expect(remaining).toHaveLength(9);
        expect(remaining.map((row) => row.name)).not.toContain("Won last year");
      },
    );
  });
});
