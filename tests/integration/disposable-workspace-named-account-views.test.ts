import { afterAll, describe, expect, it } from "vitest";
import { closePool, expectDbError, orgId, TEST_DATABASE_URL, userId, withSetup } from "./db-helpers";
const url = TEST_DATABASE_URL ? new URL(TEST_DATABASE_URL) : null;
afterAll(closePool);
describe.skipIf(!url || !["127.0.0.1", "localhost", "[::1]"].includes(url.hostname) || Boolean(url.search))(
  "named account list views",
  () => {
    it("caps private views, validates current scope/fields, and never stores search or private record IDs", async () => {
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
          for (const key of ["leads.read", "contacts.read", "companies.read", "products.read"])
            await db.query(
              "insert into role_permissions(organization_id,role_id,permission_key,scope) values($1,$2,$3,'own') on conflict(role_id,permission_key) do update set scope='own'",
              [org, role, key],
            );
        },
        { email: "manager@falcon.dev" },
        async (db) => {
          const rpc = "select public.workspace_named_list_view($1,$2,$3,$4,$5,$6) d";
          const call = async (
            entity: string,
            op: string,
            id: string | null = null,
            name: string | null = null,
            value: unknown = null,
          ) =>
            (await db.query(rpc, [org, entity, op, id, name, value == null ? null : JSON.stringify(value)])).rows[0].d;
          const lead = { sort: "full_name", direction: "asc", filters: { view: "converted", priority: "urgent" } };
          expect(await call("leads", "save", null, "Urgent leads", lead)).toEqual({ status: "ok" });
          expect(await call("leads", "save", null, "urgent leads", lead)).toEqual({ status: "duplicate" });
          expect(await call("leads", "save", null, "b08fee19-dcbf-4111-add8-123456789abc", lead)).toEqual({
            status: "name",
          });
          expect(await call("leads", "save", null, "Saved search", { ...lead, filters: { q: "Sensitive" } })).toEqual({
            status: "unavailable",
          });
          expect(await call("leads", "save", null, "Customer ID", { ...lead, filters: { company: owner } })).toEqual({
            status: "unavailable",
          });
          expect(await call("leads", "save", null, "Foreign selector", { ...lead, search: "name" })).toEqual({
            status: "unavailable",
          });
          expect(
            await call("contacts", "save", null, "الفريق", { sort: "full_name", direction: "asc", filters: {} }),
          ).toEqual({ status: "ok" });
          expect(
            await call("companies", "save", null, "Company size", {
              sort: "industry",
              direction: "asc",
              filters: { size: "501-1000" },
            }),
          ).toEqual({ status: "ok" });
          expect(
            await call("products", "save", null, "Products", {
              sort: "sku",
              direction: "desc",
              filters: { status: "active", type: "product" },
            }),
          ).toEqual({ status: "ok" });
          const singleton = "select public.workspace_saved_list_view($1,'leads',$2,$3) d";
          expect((await db.query(singleton, [org, "save", JSON.stringify(lead)])).rows[0].d).toEqual(lead);
          const listing = await call("leads", "list");
          expect(listing.rows).toEqual([{ id: expect.any(String), name: "Urgent leads", available: true }]);
          const id = listing.rows[0].id;
          expect(await call("leads", "load", id)).toEqual({ status: "ok", view: lead });
          expect(await call("contacts", "load", id)).toEqual({ status: "unavailable" });
          await expectDbError(db, rpc, [foreign, "leads", "list", null, null, null], /permission/i);
          await db.query("select set_config('request.jwt.claims',$1,true)", [
            JSON.stringify({ sub: owner, role: "authenticated", aal: "aal2" }),
          ]);
          expect(await call("leads", "list")).toEqual({ status: "ok", rows: [] });
          expect(await call("leads", "delete", id)).toEqual({ status: "unavailable" });
          await db.query("select set_config('request.jwt.claims',$1,true)", [
            JSON.stringify({ sub: actor, role: "authenticated", aal: "aal2" }),
          ]);
          for (const name of ["First", "Second", "Third", "Fourth"])
            expect(await call("leads", "save", null, name, lead)).toEqual({ status: "ok" });
          expect(await call("leads", "save", null, "Fifth", lead)).toEqual({ status: "limit" });
          await db.query("reset role");
          await db.query(
            "insert into field_permissions(organization_id,role_id,entity,field,access) values($1,$2,'lead','first_name','hidden') on conflict(role_id,entity,field) do update set access='hidden'",
            [org, role],
          );
          await db.query("set local role authenticated");
          expect((await call("leads", "list")).rows[0]).toEqual({ id, name: "Urgent leads", available: false });
          expect(await call("leads", "load", id)).toEqual({ status: "unavailable" });
          expect((await db.query(singleton, [org, "read", null])).rows[0].d).toBeNull();
          expect(await call("leads", "delete", id)).toEqual({ status: "ok" });
          expect((await call("leads", "list")).rows).toHaveLength(4);
        },
      );
    });
  },
);
