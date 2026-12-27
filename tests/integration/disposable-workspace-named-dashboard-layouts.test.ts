import { afterAll, describe, expect, it } from "vitest";
import { closePool, expectDbError, orgId, TEST_DATABASE_URL, userId, withSetup } from "./db-helpers";
const url = TEST_DATABASE_URL ? new URL(TEST_DATABASE_URL) : null;
afterAll(closePool);
describe.skipIf(!url || !["127.0.0.1", "localhost", "[::1]"].includes(url.hostname) || Boolean(url.search))(
  "private named account dashboard layouts",
  () => {
    it("retains separate singleton settings and enforces exact account/tenant ownership, name conflicts and five slots", async () => {
      const org = await orgId("falcon-interiors"),
        foreign = await orgId("oasis-realty");
      const owner = await userId("owner@falcon.dev"),
        peer = await userId("manager@falcon.dev");
      await withSetup(
        async () => {},
        { email: "owner@falcon.dev", aal: "aal2" },
        async (db) => {
          const sql = "select public.workspace_named_dashboard_layout($1,$2,$3,$4,$5) d";
          const call = async (
            op: string,
            id: string | null = null,
            name: string | null = null,
            value: unknown = null,
            workspace = org,
          ) =>
            (await db.query(sql, [workspace, op, id, name, value === null ? null : JSON.stringify(value)])).rows[0].d;
          const singleton = "select public.workspace_dashboard_preference($1,$2,$3) d";
          const layout = {
            order: ["lead-metrics", "agenda", "pipeline"],
            hidden: ["lead-sources"],
            wide: ["pipeline"],
          };
          const original = { order: ["agenda"], hidden: [] };
          expect((await db.query(singleton, [org, "save", JSON.stringify(original)])).rows[0].d).toEqual(original);
          expect(await call("save", null, "Overview", layout)).toEqual({ status: "ok" });
          expect(await call("save", null, "overview", layout)).toEqual({ status: "duplicate" });
          expect(await call("save", null, "private@example.test", layout)).toEqual({ status: "name" });
          expect(await call("save", null, "Injected", { ...layout, results: [1] })).toEqual({ status: "unavailable" });
          expect(await call("save", null, "Unknown", { ...layout, order: ["private"] })).toEqual({
            status: "unavailable",
          });
          const listing = await call("list");
          expect(listing.rows).toEqual([{ id: expect.any(String), name: "Overview", available: true }]);
          const id = listing.rows[0].id;
          expect(await call("load", id)).toEqual({ status: "ok", view: layout });
          expect(await call("duplicate", id, "Injected", { expectedName: "Overview", order: [] })).toEqual({
            status: "unavailable",
          });
          expect(await call("duplicate", id, "Copy", { expectedName: "Overview" })).toEqual({ status: "ok" });
          const copied = (await call("list")).rows[1];
          expect(copied.id).not.toBe(id);
          expect(await call("load", copied.id)).toEqual({ status: "ok", view: layout });
          expect(await call("rename", id, "Renamed", { expectedName: "Overview" })).toEqual({ status: "ok" });
          expect(await call("rename", id, "Stale", { expectedName: "Overview" })).toEqual({ status: "conflict" });
          expect(await call("duplicate", id, "Stale", { expectedName: "Overview" })).toEqual({ status: "conflict" });
          expect((await call("list")).rows[0]).toEqual({ id, name: "Renamed", available: true });
          await expectDbError(db, sql, [foreign, "list", null, null, null], /permission/i);
          await expectDbError(db, "select * from private.workspace_named_dashboard_layouts", [], /permission/i);
          await db.query("select set_config('request.jwt.claims',$1,true)", [
            JSON.stringify({ sub: peer, role: "authenticated", aal: "aal2" }),
          ]);
          expect(await call("list")).toEqual({ status: "ok", rows: [] });
          for (const op of ["load", "delete"]) expect(await call(op, id)).toEqual({ status: "unavailable" });
          expect(await call("rename", id, "Peer", { expectedName: "Renamed" })).toEqual({ status: "unavailable" });
          await db.query("select set_config('request.jwt.claims',$1,true)", [
            JSON.stringify({ sub: owner, role: "authenticated", aal: "aal2" }),
          ]);
          for (const name of ["Three", "Four", "Five"])
            expect(await call("duplicate", id, name, { expectedName: "Renamed" })).toEqual({ status: "ok" });
          expect(await call("duplicate", id, "Six", { expectedName: "Renamed" })).toEqual({ status: "limit" });
          expect(await call("rename", id, "Final", { expectedName: "Renamed" })).toEqual({ status: "ok" });
          expect(await call("delete", copied.id)).toEqual({ status: "ok" });
          expect((await call("list")).rows).toHaveLength(4);
          expect((await db.query(singleton, [org, "read", null])).rows[0].d).toEqual(original);
        },
      );
    });

    it("reprojects currently permitted widgets after role/field changes, copies only visible layout and denies non-dashboard roles", async () => {
      const org = await orgId("falcon-interiors"),
        manager = await userId("manager@falcon.dev");
      let role: string;
      await withSetup(
        async (db) => {
          role = (
            await db.query(
              "insert into organization_roles(organization_id,key,name,rank) values($1,'qa_dashboard_layout','QA dashboard layout',1) returning id",
              [org],
            )
          ).rows[0].id;
          await db.query("update organization_memberships set role_id=$3 where organization_id=$1 and user_id=$2", [
            org,
            manager,
            role,
          ]);
          for (const [perm, scope] of [
            ["dashboard.read", "all"],
            ["leads.read", "own"],
            ["deals.read", "team"],
            ["activities.read", "own"],
          ])
            await db.query(
              "insert into role_permissions(organization_id,role_id,permission_key,scope) values($1,$2,$3,$4)",
              [org, role, perm, scope],
            );
        },
        { email: "manager@falcon.dev", aal: "aal2" },
        async (db) => {
          const sql = "select public.workspace_named_dashboard_layout($1,$2,$3,$4,$5) d";
          const call = async (
            op: string,
            id: string | null = null,
            name: string | null = null,
            value: unknown = null,
          ) => (await db.query(sql, [org, op, id, name, value === null ? null : JSON.stringify(value)])).rows[0].d;
          const singleton = "select public.workspace_dashboard_preference($1,$2,$3) d";
          const layout = {
            order: ["lead-metrics", "lead-sources", "pipeline", "leaderboard", "agenda"],
            hidden: ["lead-sources"],
            wide: ["pipeline"],
          };
          expect(await call("save", null, "Initial", layout)).toEqual({ status: "ok" });
          const id = (await call("list")).rows[0].id;
          expect(await call("save", null, "Forged", { ...layout, order: ["quote-metrics"] })).toEqual({
            status: "unavailable",
          });
          expect((await db.query(singleton, [org, "save", JSON.stringify(layout)])).rows[0].d).toEqual(layout);
          await db.query("reset role");
          for (const [entity, field] of [
            ["lead", "source_id"],
            ["deal", "value"],
          ])
            await db.query(
              "insert into field_permissions(organization_id,role_id,entity,field,access) values($1,$2,$3,$4,'hidden') on conflict(role_id,entity,field) do update set access='hidden'",
              [org, role, entity, field],
            );
          await db.query("set local role authenticated");
          const projected = { order: ["lead-metrics", "agenda"], hidden: [], wide: [] };
          expect(await call("load", id)).toEqual({ status: "ok", view: projected });
          expect((await db.query(singleton, [org, "read", null])).rows[0].d).toEqual(projected);
          expect(await call("save", null, "Hidden", layout)).toEqual({ status: "unavailable" });
          await expectDbError(db, singleton, [org, "save", JSON.stringify(layout)], /invalid dashboard widgets/i);
          expect(await call("duplicate", id, "Copied", { expectedName: "Initial" })).toEqual({ status: "ok" });
          const copied = (await call("list")).rows[1].id;
          await db.query("reset role");
          await db.query("delete from field_permissions where role_id=$1", [role]);
          await db.query("set local role authenticated");
          expect(await call("load", id)).toEqual({ status: "ok", view: layout });
          expect(await call("load", copied)).toEqual({ status: "ok", view: projected });
          await db.query("reset role");
          await db.query("delete from role_permissions where role_id=$1 and permission_key<>'dashboard.read'", [role]);
          await db.query("set local role authenticated");
          expect((await call("list")).rows[0]).toEqual({ id, name: "Initial", available: false });
          expect(await call("load", id)).toEqual({ status: "unavailable" });
          expect(await call("delete", copied)).toEqual({ status: "ok" });
          await db.query("reset role");
          await db.query("delete from role_permissions where role_id=$1", [role]);
          await db.query("set local role authenticated");
          await expectDbError(db, sql, [org, "list", null, null, null], /permission/i);
          await expectDbError(db, singleton, [org, "read", null], /permission/i);
        },
      );
    });
  },
);
