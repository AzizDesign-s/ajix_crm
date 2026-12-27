import { afterAll, describe, expect, it } from "vitest";
import { asUser, closePool, expectDbError, orgId, TEST_DATABASE_URL, userId, withSetup } from "./db-helpers";
const url = TEST_DATABASE_URL ? new URL(TEST_DATABASE_URL) : null;
afterAll(closePool);
describe.skipIf(!url || !["localhost", "127.0.0.1", "[::1]"].includes(url.hostname) || Boolean(url.search))(
  "raw CRM field gate and guarded mutations",
  () => {
    it("denies raw hidden values, permits safe visible-field mutation and self-owned defaults", async () => {
      const org = await orgId("falcon-interiors"),
        other = await orgId("oasis-realty"),
        actor = await userId("sara@falcon.dev");
      let lead = "",
        status = "",
        foreign = "";
      await withSetup(
        async (db) => {
          const row = (
            await db.query(
              // The seed also converts leads, and a converted status is refused for a new lead.
              "select l.id,l.status_id from public.leads l join public.lead_statuses s on s.id=l.status_id where l.organization_id=$1 and l.owner_id=$2 and l.deleted_at is null and s.is_active and s.category<>'converted' order by l.created_at,l.id limit 1",
              [org, actor],
            )
          ).rows[0]!;
          lead = row.id;
          status = row.status_id;
          foreign = (
            await db.query("select id from public.leads where organization_id=$1 and deleted_at is null limit 1", [
              other,
            ])
          ).rows[0]!.id;
          await db.query(
            "insert into field_permissions(organization_id,role_id,entity,field,access) select organization_id,role_id,'lead',v.field,v.access from organization_memberships cross join (values ('email','hidden'),('score','read')) v(field,access) where organization_id=$1 and user_id=$2 on conflict(role_id,entity,field) do update set access=excluded.access",
            [org, actor],
          );
        },
        { email: "sara@falcon.dev" },
        async (db) => {
          expect((await db.query("select email from public.leads where id=$1", [lead])).rowCount).toBe(0);
          const projected = (await db.query("select workspace_lead_projection($1,$2) as result", [org, lead])).rows[0]!
            .result.rows[0];
          expect(projected.id).toBe(lead);
          expect(projected).not.toHaveProperty("email");
          const update = "select workspace_safe_field_update($1,'lead',$2,$3) as id";
          await expectDbError(
            db,
            update,
            [org, lead, JSON.stringify({ email: "test@example.invalid" })],
            /cannot change one or more/,
          );
          await expectDbError(db, update, [org, lead, JSON.stringify({ score: 10 })], /cannot change one or more/);
          await expectDbError(db, update, [org, lead, JSON.stringify({ owner_id: actor })], /not available/);
          await expectDbError(
            db,
            update,
            [org, foreign, JSON.stringify({ first_name: "Not ours" })],
            /permission|forbidden/i,
          );
          expect((await db.query(update, [org, lead, JSON.stringify({ first_name: "Safe update" })])).rows[0]!.id).toBe(
            lead,
          );
          expect(
            (await db.query("select workspace_lead_projection($1,$2) as result", [org, lead])).rows[0]!.result.rows[0]
              .first_name,
          ).toBe("Safe update");
          const create = "select workspace_safe_field_insert($1,'lead',$2) as id";
          await expectDbError(
            db,
            create,
            [org, JSON.stringify({ first_name: "Forbidden", status_id: status, email: "test@example.invalid" })],
            /cannot set one or more/,
          );
          const newId = (
            await db.query(create, [org, JSON.stringify({ first_name: "Safe creation", status_id: status })])
          ).rows[0]!.id;
          const created = (await db.query("select workspace_lead_projection($1,$2) as result", [org, newId])).rows[0]!
            .result.rows[0];
          expect(created.first_name).toBe("Safe creation");
          expect(created.owner_id).toBe(actor);
          expect(created.score).toBe(0);
        },
      );
      await asUser({ email: "owner@falcon.dev" }, async (db) => {
        expect(
          (await db.query("select id from public.leads where id=$1 and organization_id=$2", [lead, org])).rowCount,
        ).toBe(1);
      });
    });
  },
);
