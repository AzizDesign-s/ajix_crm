import { afterAll, describe, expect, it } from "vitest";
import { closePool, expectDbError, orgId, TEST_DATABASE_URL, userId, withSetup } from "./db-helpers";

const url = TEST_DATABASE_URL ? new URL(TEST_DATABASE_URL) : null;
afterAll(closePool);
describe.skipIf(!url || !["127.0.0.1", "localhost", "[::1]"].includes(url.hostname) || Boolean(url.search))(
  "private named account view rename and duplication",
  () => {
    it("mutates only the private source, copies authorized settings exactly, and rejects stale or restricted edits", async () => {
      const org = await orgId("falcon-interiors");
      const foreign = await orgId("oasis-realty");
      const actor = await userId("manager@falcon.dev");
      const other = await userId("owner@falcon.dev");
      let role: string;
      await withSetup(
        async (db) => {
          role = (
            await db.query("select role_id from organization_memberships where organization_id=$1 and user_id=$2", [
              org,
              actor,
            ])
          ).rows[0].role_id;
          for (const key of ["leads.read", "contacts.read", "deals.read"])
            await db.query(
              "insert into role_permissions(organization_id,role_id,permission_key,scope) values($1,$2,$3,'own') on conflict(role_id,permission_key) do update set scope='own'",
              [org, role, key],
            );
        },
        { email: "manager@falcon.dev" },
        async (db) => {
          const sql = "select public.workspace_named_list_view($1,$2,$3,$4,$5,$6) d";
          const call = async (
            op: string,
            id: string | null = null,
            name: string | null = null,
            value: unknown = null,
            entity = "leads",
          ) =>
            (await db.query(sql, [org, entity, op, id, name, value === null ? null : JSON.stringify(value)])).rows[0].d;
          const settings = { sort: "full_name", direction: "asc", filters: { view: "active", priority: "urgent" } };
          expect(await call("save", null, "Source", settings)).toEqual({ status: "ok" });
          const id = (await call("list")).rows[0].id;
          expect(
            await call("duplicate", id, "Injected", { expectedName: "Source", filters: { priority: "low" } }),
          ).toEqual({ status: "unavailable" });
          expect(await call("duplicate", id, "Copy", { expectedName: "Source" })).toEqual({ status: "ok" });
          const copy = (await call("list")).rows[1];
          expect(copy).toMatchObject({ name: "Copy", available: true });
          expect(copy.id).not.toBe(id);
          expect(await call("load", copy.id)).toEqual({ status: "ok", view: settings });
          expect(await call("rename", id, "copy", { expectedName: "Source" })).toEqual({ status: "duplicate" });
          expect(await call("rename", id, "bad@example.test", { expectedName: "Source" })).toEqual({ status: "name" });
          expect(await call("rename", id, " Renamed  view ", { expectedName: "Source" })).toEqual({ status: "ok" });
          expect(await call("rename", id, "Stale rename", { expectedName: "Source" })).toEqual({ status: "conflict" });
          expect(await call("duplicate", id, "Stale copy", { expectedName: "Source" })).toEqual({ status: "conflict" });
          expect(await call("rename", id, "Wrong entity", { expectedName: "Renamed view" }, "contacts")).toEqual({
            status: "unavailable",
          });
          expect(await call("load", id)).toEqual({ status: "ok", view: settings });
          expect((await call("list")).rows).toEqual([
            { id, name: "Renamed view", available: true },
            { id: copy.id, name: "Copy", available: true },
          ]);
          await expectDbError(
            db,
            sql,
            [foreign, "leads", "rename", id, "Foreign", JSON.stringify({ expectedName: "Renamed view" })],
            /permission/i,
          );
          await db.query("select set_config('request.jwt.claims',$1,true)", [
            JSON.stringify({ sub: other, role: "authenticated", aal: "aal2" }),
          ]);
          expect(await call("rename", id, "Peer rename", { expectedName: "Renamed view" })).toEqual({
            status: "unavailable",
          });
          expect(await call("duplicate", id, "Peer copy", { expectedName: "Renamed view" })).toEqual({
            status: "unavailable",
          });
          expect(await call("list")).toEqual({ status: "ok", rows: [] });
          await db.query("select set_config('request.jwt.claims',$1,true)", [
            JSON.stringify({ sub: actor, role: "authenticated", aal: "aal2" }),
          ]);
          await expectDbError(db, "select * from private.workspace_named_list_views", [], /permission/i);
          for (const name of ["Third", "Fourth", "Fifth"])
            expect(await call("duplicate", id, name, { expectedName: "Renamed view" })).toEqual({ status: "ok" });
          expect(await call("duplicate", id, "Sixth", { expectedName: "Renamed view" })).toEqual({ status: "limit" });
          expect(await call("rename", id, "Final name", { expectedName: "Renamed view" })).toEqual({ status: "ok" });
          expect((await call("list")).rows).toHaveLength(5);
          await db.query("reset role");
          await db.query(
            "insert into field_permissions(organization_id,role_id,entity,field,access) values($1,$2,'lead','first_name','hidden') on conflict(role_id,entity,field) do update set access='hidden'",
            [org, role],
          );
          await db.query("set local role authenticated");
          expect(await call("rename", id, "Restricted", { expectedName: "Final name" })).toEqual({
            status: "unavailable",
          });
          expect(await call("duplicate", id, "Restricted", { expectedName: "Final name" })).toEqual({
            status: "unavailable",
          });
          expect(await call("load", id)).toEqual({ status: "unavailable" });
          expect((await call("list")).rows[0]).toEqual({ id, name: "Final name", available: false });
          expect(await call("delete", copy.id)).toEqual({ status: "ok" });
        },
      );
    });
  },
);
