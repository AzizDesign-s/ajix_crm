import { afterAll, describe, expect, it } from "vitest";
import { closePool, expectDbError, orgId, TEST_DATABASE_URL, userId, withSetup } from "./db-helpers";
const url = TEST_DATABASE_URL ? new URL(TEST_DATABASE_URL) : null;
afterAll(closePool);
describe.skipIf(!url || !["localhost", "127.0.0.1", "[::1]"].includes(url.hostname) || Boolean(url.search))(
  "safe creation metadata validation",
  () => {
    it("requires an active same-tenant lead status and never accepts foreign status", async () => {
      const org = await orgId("falcon-interiors"),
        other = await orgId("oasis-realty"),
        actor = await userId("sara@falcon.dev");
      let ownStatus = "",
        foreign = "";
      await withSetup(
        async (db) => {
          ownStatus = (
            await db.query(
              "select id from lead_statuses where organization_id=$1 and is_active and category<>'converted' limit 1",
              [org],
            )
          ).rows[0]!.id;
          foreign = (
            await db.query("select id from lead_statuses where organization_id=$1 and is_active limit 1", [other])
          ).rows[0]!.id;
          await db.query(
            "insert into field_permissions(organization_id,role_id,entity,field,access) select organization_id,role_id,'lead','email','hidden' from organization_memberships where organization_id=$1 and user_id=$2 on conflict(role_id,entity,field) do update set access=excluded.access",
            [org, actor],
          );
        },
        { email: "sara@falcon.dev" },
        async (db) => {
          const sql = "select workspace_safe_field_insert($1,'lead',$2) as id";
          await expectDbError(
            db,
            sql,
            [org, JSON.stringify({ first_name: "Wrong status", status_id: foreign })],
            /active lead status/,
          );
          expect(
            (await db.query(sql, [org, JSON.stringify({ first_name: "Valid lead", status_id: ownStatus })])).rows[0]!
              .id,
          ).toBeTruthy();
        },
      );
    });
  },
);
