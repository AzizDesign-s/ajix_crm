import { afterAll, describe, expect, it } from "vitest";
import { closePool, orgId, TEST_DATABASE_URL, withSetup } from "./db-helpers";
const url = TEST_DATABASE_URL ? new URL(TEST_DATABASE_URL) : null;
const enabled =
  process.env.E2E_LOCAL_AUTH_QA === "1" &&
  url?.hostname === "127.0.0.1" &&
  url.port === "55422" &&
  url.pathname === "/postgres" &&
  !url.search;
afterAll(closePool);

describe.skipIf(!enabled)("isolated quotation internal approval counts", () => {
  it("matches the ordinary current quotation statuses with real zero values", async () => {
    const org = await orgId("falcon-interiors");
    const expected: Record<string, number> = { approved: 0, rejected: 0, changes_requested: 0 };
    await withSetup(
      async (db) => {
        const rows = (
          await db.query(
            "select internal_status,count(*) from public.quotations where organization_id=$1 and deleted_at is null and internal_status in ('approved','rejected','changes_requested') group by internal_status",
            [org],
          )
        ).rows;
        for (const row of rows) expected[row.internal_status] = Number(row.count);
      },
      { email: "owner@falcon.dev", aal: "aal2" },
      async (db) => {
        const actual = (await db.query("select public.workspace_dashboard_quotation_approval_counts($1) as v", [org]))
          .rows[0].v;
        expect(actual).toEqual(expected);
      },
    );
  });
});
