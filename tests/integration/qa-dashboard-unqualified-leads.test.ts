import { afterAll, describe, expect, it } from "vitest";
import { asUser, closePool, orgId, userId, TEST_DATABASE_URL, withSetup } from "./db-helpers";
const url = TEST_DATABASE_URL ? new URL(TEST_DATABASE_URL) : null;
const enabled =
  process.env.E2E_LOCAL_AUTH_QA === "1" &&
  url?.hostname === "127.0.0.1" &&
  url.port === "55422" &&
  url.pathname === "/postgres" &&
  !url.search;
afterAll(closePool);

describe.skipIf(!enabled)("isolated unqualified lead dashboard snapshot", () => {
  it("matches active unqualified category counts for the ordinary owner and own-record employee", async () => {
    const org = await orgId("falcon-interiors");
    const sara = await userId("sara@falcon.dev");
    const source =
      "select count(*) from public.leads l join public.lead_statuses s on s.organization_id=l.organization_id and s.id=l.status_id where l.organization_id=$1 and l.deleted_at is null and l.archived_at is null and s.category='unqualified'";
    let expectedOwn = 0;
    let expectedAll = 0;
    await withSetup(
      async (db) => {
        expectedOwn = Number((await db.query(source + " and l.owner_id=$2", [org, sara])).rows[0].count);
        expectedAll = Number((await db.query(source, [org])).rows[0].count);
      },
      { email: "sara@falcon.dev" },
      async (db) => {
        const actual = (await db.query("select public.workspace_dashboard_unqualified_leads($1) as n", [org])).rows[0]
          .n;
        expect(actual).not.toBeNull();
        expect(Number(actual)).toBe(expectedOwn);
      },
    );
    await asUser({ email: "owner@falcon.dev", aal: "aal2" }, async (db) => {
      const actual = (await db.query("select public.workspace_dashboard_unqualified_leads($1) as n", [org])).rows[0].n;
      expect(actual).not.toBeNull();
      expect(Number(actual)).toBe(expectedAll);
    });
  });
});
