import { afterAll, describe, expect, it } from "vitest";
import { closePool, expectDbError, orgId, TEST_DATABASE_URL, userId, withSetup } from "./db-helpers";
const url = TEST_DATABASE_URL ? new URL(TEST_DATABASE_URL) : null;
afterAll(closePool);
describe.skipIf(!url || !["localhost", "127.0.0.1", "[::1]"].includes(url.hostname) || Boolean(url.search))(
  "workspace field insert restrictions",
  () => {
    it("rejects nondefault restricted field writes but permits ordinary empty-field creation", async () => {
      const org = await orgId("falcon-interiors");
      const actor = await userId("sara@falcon.dev");
      const other = await userId("manager@falcon.dev");
      await withSetup(
        async (db) => {
          await db.query(
            "insert into public.field_permissions (organization_id,role_id,entity,field,access) select organization_id,role_id,'lead',v.field,v.access from public.organization_memberships cross join (values ('email','hidden'),('score','read'),('owner_id','read')) v(field,access) where organization_id=$1 and user_id=$2 on conflict(role_id,entity,field) do update set access=excluded.access",
            [org, actor],
          );
        },
        { email: "sara@falcon.dev" },
        async (db) => {
          const status = (
            await db.query("select id from lead_statuses where organization_id=$1 and is_active limit 1", [org])
          ).rows[0]!.id;
          const query =
            "insert into leads(organization_id, first_name, status_id, owner_id, email, score) values ($1,'QA field insert',$2,$3,$4,$5) returning id";
          await expectDbError(
            db,
            query,
            [org, status, actor, "synthetic@example.invalid", 0],
            /cannot set one or more/,
          );
          await expectDbError(db, query, [org, status, actor, null, 10], /cannot set one or more/);
          await expectDbError(db, query, [org, status, other, null, 0], /cannot set one or more/);
          const gated = (
            await db.query(
              "select to_regprocedure('public.workspace_safe_field_insert(uuid,text,jsonb)') is not null as enabled",
            )
          ).rows[0]!.enabled;
          if (gated) {
            await expectDbError(db, query, [org, status, actor, null, 0], /row-level security/);
            const created = await db.query("select workspace_safe_field_insert($1,'lead',$2) as id", [
              org,
              JSON.stringify({ first_name: "QA field insert", status_id: status }),
            ]);
            expect(created.rows[0]!.id).toBeTruthy();
          } else {
            expect((await db.query(query, [org, status, actor, null, 0])).rowCount).toBe(1);
          }
        },
      );
    });
  },
);
