import { afterAll, describe, expect, it } from "vitest";
import { asUser, closePool, orgId, userId, TEST_DATABASE_URL, withSetup } from "./db-helpers";
const url = TEST_DATABASE_URL ? new URL(TEST_DATABASE_URL) : null;
afterAll(closePool);
describe.skipIf(!url || !["127.0.0.1", "localhost", "[::1]"].includes(url.hostname) || Boolean(url.search))(
  "workspace dashboard guarded API",
  () => {
    it("loads permitted own records without raw CRM grants, hides foreign workspace", async () => {
      const org = await orgId("falcon-interiors"),
        other = await orgId("oasis-realty"),
        actor = await userId("sara@falcon.dev");
      let expected = 0;
      await withSetup(
        async (db) => {
          expected = Number(
            (
              await db.query(
                "select count(*) from leads where organization_id=$1 and owner_id=$2 and deleted_at is null and archived_at is null",
                [org, actor],
              )
            ).rows[0]!.count,
          );
          await db.query(
            "revoke select on public.leads,public.deals,public.quotations,public.activities from authenticated",
          );
        },
        { email: "sara@falcon.dev" },
        async (db) => {
          const result = (await db.query("select crm_dashboard($1,now()-interval '90 days',now()) as result", [org]))
            .rows[0]!.result;
          expect(result).not.toBeNull();
          expect(result.leads.total).toBe(expected);
          expect(
            (await db.query("select crm_dashboard($1,now()-interval '90 days',now()) as result", [other])).rows[0]!
              .result,
          ).toBeNull();
        },
      );
      await asUser({ email: "owner@falcon.dev" }, async (db) => {
        const result = (await db.query("select crm_dashboard($1,now()-interval '90 days',now()) as result", [org]))
          .rows[0]!.result;
        expect(result.leads.total).toBeGreaterThanOrEqual(expected);
      });
    });
  },
);
