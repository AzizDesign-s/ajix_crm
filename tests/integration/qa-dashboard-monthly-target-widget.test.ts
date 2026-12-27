import { afterAll, describe, expect, it } from "vitest";
import { closePool, orgId, TEST_DATABASE_URL, userId, withSetup } from "./db-helpers";

const target = TEST_DATABASE_URL ? new URL(TEST_DATABASE_URL) : null;
afterAll(closePool);
describe.skipIf(
  !target ||
    target.hostname !== "127.0.0.1" ||
    target.port !== "55422" ||
    target.pathname !== "/postgres" ||
    Boolean(target.search),
)("local dashboard monthly target widget", () => {
  const patch = JSON.stringify({ order: ["monthly-target"], hidden: [] });
  it("permits an authorized owner to save the monthly target widget, without persisting any fixture mutation", async () => {
    const org = await orgId("falcon-interiors");
    await withSetup(
      async () => {},
      { email: "owner@falcon.dev", aal: "aal2" },
      async (db) => {
        const result = await db.query("select public.workspace_dashboard_preference($1,'save',$2) d", [org, patch]);
        expect(result.rows[0].d).toEqual(JSON.parse(patch));
        const forecast = await db.query("select public.workspace_monthly_target_forecast($1) d", [org]);
        expect(forecast.rows[0].d).toMatchObject({ currency: "AED", booked: expect.any(String) });
      },
    );
  });
  it("omits target preferences if an otherwise authorized manager has a hidden forecast dependency", async () => {
    const [org, manager] = await Promise.all([orgId("falcon-interiors"), userId("manager@falcon.dev")]);
    await withSetup(
      async (db) => {
        const role = (
          await db.query("select role_id from organization_memberships where organization_id=$1 and user_id=$2", [
            org,
            manager,
          ])
        ).rows[0].role_id;
        for (const key of ["dashboard.read", "reports.read", "deals.read"]) {
          await db.query(
            "insert into role_permissions(organization_id,role_id,permission_key,scope) values($1,$2,$3,'all') on conflict(role_id,permission_key) do update set scope='all'",
            [org, role, key],
          );
        }
        await db.query(
          "insert into field_permissions(organization_id,role_id,entity,field,access) values($1,$2,'deal','probability','hidden') on conflict(role_id,entity,field) do update set access='hidden'",
          [org, role],
        );
      },
      { email: "manager@falcon.dev", aal: "aal2" },
      async (db) => {
        const result = await db.query(
          "select public.workspace_named_dashboard_layout($1,'save',null,'QA monthly target',$2) d",
          [org, patch],
        );
        expect(result.rows[0].d).toEqual({ status: "unavailable" });
      },
    );
  });
});
