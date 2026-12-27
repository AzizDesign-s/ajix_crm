import { afterAll, describe, expect, it } from "vitest";
import { asUser, closePool, expectDbError, orgId, TEST_DATABASE_URL, userId, withSetup } from "./db-helpers";
const url = TEST_DATABASE_URL ? new URL(TEST_DATABASE_URL) : null;
afterAll(closePool);
describe.skipIf(!url || !["127.0.0.1", "localhost", "[::1]"].includes(url.hostname) || Boolean(url.search))(
  "workspace aggregate field restriction",
  () => {
    it("removes hidden deal values from dashboard and refuses monetary reports, preserving visible admin data", async () => {
      const org = await orgId("falcon-interiors"),
        actor = await userId("sara@falcon.dev");
      await withSetup(
        async (db) => {
          await db.query(
            "insert into role_permissions(organization_id,role_id,permission_key,scope) select organization_id,role_id,'reports.read','all' from organization_memberships where organization_id=$1 and user_id=$2 on conflict(role_id,permission_key) do update set scope=excluded.scope",
            [org, actor],
          );
          await db.query(
            "insert into field_permissions(organization_id,role_id,entity,field,access) select organization_id,role_id,'deal',v.field,'hidden' from organization_memberships cross join (values ('value'),('owner_id')) v(field) where organization_id=$1 and user_id=$2 on conflict(role_id,entity,field) do update set access=excluded.access",
            [org, actor],
          );
        },
        { email: "sara@falcon.dev" },
        async (db) => {
          const result = (await db.query("select crm_dashboard($1,now()-interval '90 days',now()) as result", [org]))
            .rows[0]!.result;
          expect(result.deals).not.toHaveProperty("won_value");
          expect(result.deals).not.toHaveProperty("pipeline_value");
          expect(result.deals).not.toHaveProperty("weighted_value");
          expect(result.leaderboard).toEqual([]);
          expect(result.won_trend).toEqual([]);
          for (const row of result.pipeline_by_stage) expect(row).not.toHaveProperty("value");
          await expectDbError(
            db,
            "select crm_report($1,'pipeline',now()-interval '90 days',now(),'{}')",
            [org],
            /monetary reports|not have access to reports/,
          );
        },
      );
      await asUser({ email: "owner@falcon.dev" }, async (db) => {
        const result = (await db.query("select crm_dashboard($1,now()-interval '90 days',now()) as result", [org]))
          .rows[0]!.result;
        expect(result.deals).toHaveProperty("pipeline_value");
        expect(result.deals).toHaveProperty("weighted_value");
      });
    });
  },
);
