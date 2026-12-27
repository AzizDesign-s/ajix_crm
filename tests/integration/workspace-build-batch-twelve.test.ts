import type { PoolClient } from "pg";
import { afterAll, describe, expect, it } from "vitest";
import { closePool, expectDbError, orgId, TEST_DATABASE_URL, withSetup } from "./db-helpers";

afterAll(closePool);
const owner = { email: "owner@falcon.dev", aal: "aal2" as const };
const none = async () => {};
const value = async (db: PoolClient, sql: string, p: unknown[]) =>
  (await db.query(`select ${sql} data`, p)).rows[0].data;
const save = "public.workspace_dashboard_preference($1,'save',$2)";
const read = "public.workspace_dashboard_preference($1,'read')";

describe.skipIf(!TEST_DATABASE_URL)("build batch twelve", () => {
  it("saves a stacked chart, keeps older chart types and still refuses unknown ones", async () => {
    const org = await orgId("falcon-interiors");
    await withSetup(none, owner, async (db) => {
      const layout = {
        order: ["lead-sources", "lead-conversion", "pipeline"],
        hidden: [],
        options: {
          "lead-sources": { chart: "stacked", legend: true },
          "lead-conversion": { chart: "stacked" },
          pipeline: { chart: "donut" },
        },
      };
      await db.query(`select ${save}`, [org, layout]);
      expect(await value(db, read, [org])).toEqual(layout);
      for (const chart of ["pie", "Stacked", "", null])
        await expectDbError(db, `select ${save}`, [org, { ...layout, options: { pipeline: { chart } } }], /.+/);
    });
  });
  it("keeps the layout rule private", async () => {
    await withSetup(none, owner, async (db) => {
      await expectDbError(
        db,
        "select private.workspace_dashboard_layout_valid($1,$2)",
        [{ order: [], hidden: [] }, ["pipeline"]],
        /permission denied/i,
      );
    });
  });
});
