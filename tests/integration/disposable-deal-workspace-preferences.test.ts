import { afterAll, describe, expect, it } from "vitest";
import { closePool, expectDbError, orgId, TEST_DATABASE_URL, userId, withSetup } from "./db-helpers";
const url = TEST_DATABASE_URL ? new URL(TEST_DATABASE_URL) : null;
afterAll(closePool);
describe.skipIf(!url || !["127.0.0.1", "localhost", "[::1]"].includes(url.hostname) || Boolean(url.search))(
  "Deals personal list/table preferences",
  () => {
    it("isolates stores by user/module/workspace, validates settings and stops loading protected column choices", async () => {
      const org = await orgId("falcon-interiors"),
        foreign = await orgId("oasis-realty"),
        actor = await userId("manager@falcon.dev"),
        owner = await userId("owner@falcon.dev");
      let role: string;
      await withSetup(
        async (db) => {
          role = (
            await db.query("select role_id from organization_memberships where organization_id=$1 and user_id=$2", [
              org,
              actor,
            ])
          ).rows[0].role_id;
          for (const key of ["deals.read", "contacts.read"])
            await db.query(
              "insert into role_permissions(organization_id,role_id,permission_key,scope) values($1,$2,$3,'own') on conflict(role_id,permission_key) do update set scope='own'",
              [org, role, key],
            );
        },
        { email: "manager@falcon.dev" },
        async (db) => {
          const named = "select public.workspace_named_list_view($1,'deals',$2,$3,$4,$5) d";
          const singleton = "select public.workspace_saved_list_view($1,'deals',$2,$3) d";
          const columns = "select public.workspace_table_preference($1,'deals',$2,$3) d";
          const preset = { sort: "expected_close_date", direction: "asc", filters: { status: "won" } };
          const layout = {
            order: ["value", "stage_name", "contact_name", "weighted"],
            hidden: ["owner_name", "contact_name"],
            density: "compact",
          };
          const call = async (sql: string, params: unknown[]) => (await db.query(sql, params)).rows[0].d;
          const jwt = async (sub: string) => {
            await db.query("select set_config('request.jwt.claims',$1,true)", [
              JSON.stringify({ sub, role: "authenticated", aal: "aal2" }),
            ]);
          };
          const save = async (value: unknown) => call(named, [org, "save", null, "Won deals", JSON.stringify(value)]);
          expect(await save({ ...preset, filters: { status: "won", company: owner } })).toEqual({
            status: "unavailable",
          });
          expect(await save({ ...preset, filters: { stage: "typed text" } })).toEqual({ status: "unavailable" });
          expect(await save({ ...preset, filters: { dealMatch: "any" } })).toEqual({ status: "unavailable" });
          expect(await save({ ...preset, sort: "value" })).toEqual({ status: "unavailable" });
          expect(await save(preset)).toEqual({ status: "ok" });
          expect(await call(singleton, [org, "save", JSON.stringify(preset)])).toEqual(preset);
          const listing = await call(named, [org, "list", null, null, null]);
          const id = listing.rows[0].id;
          expect(await call(named, [org, "load", id, null, null])).toEqual({ status: "ok", view: preset });
          expect(await call(columns, [org, "save", JSON.stringify(layout)])).toEqual(layout);
          await expectDbError(
            db,
            columns,
            [org, "save", JSON.stringify({ ...layout, hidden: ["pipeline_id"] })],
            /invalid table columns/i,
          );
          await expectDbError(
            db,
            columns,
            [org, "save", JSON.stringify({ ...layout, hidden: ["owner_name", "owner_name"] })],
            /invalid table columns/i,
          );
          await expectDbError(db, columns, [foreign, "read", null], /permission/i);
          await expectDbError(db, named, [foreign, "list", null, null, null], /permission/i);
          await jwt(owner);
          expect(await call(named, [org, "load", id, null, null])).toEqual({ status: "unavailable" });
          expect(await call(columns, [org, "read", null])).toBeNull();
          await jwt(actor);
          await db.query("reset role");
          for (const [entity, field] of [
            ["deal", "status"],
            ["deal", "currency"],
            ["contact", "first_name"],
          ]) {
            await db.query(
              "insert into field_permissions(organization_id,role_id,entity,field,access) values($1,$2,$3,$4,'hidden') on conflict(role_id,entity,field) do update set access='hidden'",
              [org, role, entity, field],
            );
          }
          await db.query("set local role authenticated");
          expect(await call(named, [org, "load", id, null, null])).toEqual({ status: "unavailable" });
          expect(await call(singleton, [org, "read", null])).toBeNull();
          expect(await call(columns, [org, "read", null])).toEqual({
            order: [],
            hidden: ["owner_name"],
            density: "compact",
          });
          await expectDbError(db, columns, [org, "save", JSON.stringify(layout)], /invalid table columns/i);
          expect(await call(named, [org, "delete", id, null, null])).toEqual({ status: "ok" });
          await db.query("reset role");
          await db.query(
            "delete from role_permissions where organization_id=$1 and role_id=$2 and permission_key='deals.read'",
            [org, role],
          );
          await db.query("set local role authenticated");
          await expectDbError(db, columns, [org, "read", null], /permission/i);
          await expectDbError(db, named, [org, "list", null, null, null], /permission/i);
        },
      );
    });
  },
);
