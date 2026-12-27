import { afterAll, describe, expect, it } from "vitest";
import { closePool, expectDbError, orgId, TEST_DATABASE_URL, userId, withSetup } from "./db-helpers";
const url = TEST_DATABASE_URL ? new URL(TEST_DATABASE_URL) : null;
afterAll(closePool);
describe.skipIf(!url || !["127.0.0.1", "localhost", "[::1]"].includes(url.hostname) || Boolean(url.search))(
  "role-specific Contacts layout",
  () => {
    it("requires AAL2 and exact delegation, isolates roles and tenants, and reprojects newly restricted columns", async () => {
      const org = await orgId("falcon-interiors"),
        other = await orgId("oasis-realty"),
        admin = await userId("owner@falcon.dev"),
        manager = await userId("manager@falcon.dev"),
        reader = await userId("sara@falcon.dev");
      let standard: string, managerRole: string, adminRole: string, foreignRole: string, narrow: string;
      await withSetup(
        async (db) => {
          const roles = (await db.query("select id,key from organization_roles where organization_id=$1", [org])).rows;
          standard = roles.find((r) => r.key === "standard_user")!.id;
          managerRole = roles.find((r) => r.key === "manager")!.id;
          adminRole = roles.find((r) => r.key === "org_admin")!.id;
          foreignRole = (
            await db.query("select id from organization_roles where organization_id=$1 and not is_superuser limit 1", [
              other,
            ])
          ).rows[0].id;
          narrow = (
            await db.query(
              "insert into organization_roles(organization_id,key,name,rank) values($1,'qa_contact_layout','QA Narrow',1) returning id",
              [org],
            )
          ).rows[0].id;
          for (const [role, key, scope] of [
            [managerRole, "roles.manage", "all"],
            [managerRole, "settings.manage", "all"],
            [managerRole, "contacts.read", "all"],
            [narrow, "contacts.read", "own"],
            [standard, "companies.read", "own"],
          ]) {
            await db.query(
              "insert into role_permissions(organization_id,role_id,permission_key,scope) values($1,$2,$3,$4) on conflict(role_id,permission_key) do update set scope=excluded.scope",
              [org, role, key, scope],
            );
          }
          await db.query(
            "insert into field_permissions(organization_id,role_id,entity,field,access) values($1,$2,'contact','email','hidden') on conflict(role_id,entity,field) do update set access='hidden'",
            [org, standard],
          );
        },
        { email: "owner@falcon.dev", aal: "aal2" },
        async (db) => {
          const rpc = "select public.workspace_contact_role_table_default($1,$2,$3,$4) d";
          const call = async (op: string, id?: string, layout?: unknown, workspace = org) =>
            (await db.query(rpc, [workspace, op, id ?? null, layout === undefined ? null : JSON.stringify(layout)]))
              .rows[0].d;
          const jwt = async (sub: string, aal = "aal2") => {
            await db.query("select set_config('request.jwt.claims',$1,true)", [
              JSON.stringify({ sub, role: "authenticated", aal }),
            ]);
          };
          const layout = {
            order: ["company_name", "email", "owner_name"],
            hidden: ["email", "phone"],
            density: "compact",
          };
          expect((await call("read")).roles).toContainEqual(
            expect.objectContaining({ id: standard, hasDefault: false }),
          );
          expect((await call("read")).roles).not.toEqual(
            expect.arrayContaining([expect.objectContaining({ id: adminRole })]),
          );
          await jwt(admin, "aal1");
          expect((await call("read")).roles).toEqual([]);
          await expectDbError(db, rpc, [org, "save", standard, JSON.stringify(layout)], /permission/i);
          await jwt(admin);
          await expectDbError(db, rpc, [org, "save", foreignRole, JSON.stringify(layout)], /permission/i);
          await expectDbError(db, rpc, [org, "save", adminRole, JSON.stringify(layout)], /permission/i);
          await expectDbError(
            db,
            rpc,
            [org, "save", standard, JSON.stringify({ ...layout, hidden: ["company_name", "company_name"] })],
            /invalid role columns/i,
          );
          await expectDbError(
            db,
            rpc,
            [org, "save", standard, JSON.stringify({ ...layout, hidden: ["full_name"] })],
            /invalid role columns/i,
          );
          expect(await call("save", standard, layout)).toEqual({
            order: ["company_name", "owner_name"],
            hidden: ["phone"],
            density: "compact",
          });
          expect((await call("read")).layout).toBeNull();
          await jwt(reader);
          expect(await call("read")).toEqual({
            layout: { order: ["company_name", "owner_name"], hidden: ["phone"], density: "compact" },
            roles: [],
          });
          await expectDbError(db, rpc, [other, "read", null, null], /permission/i);
          await expectDbError(db, rpc, [org, "clear", standard, null], /permission/i);
          await jwt(manager);
          await expectDbError(db, rpc, [org, "save", managerRole, JSON.stringify(layout)], /permission|at or above/i);
          expect(await call("save", narrow, layout)).toMatchObject({ density: "compact" });
          await db.query("reset role");
          await db.query(
            "insert into field_permissions(organization_id,role_id,entity,field,access) values($1,$2,'company','name','hidden') on conflict(role_id,entity,field) do update set access='hidden'",
            [org, standard],
          );
          const audit = await db.query(
            "select count(*)::int n from audit_logs where organization_id=$1 and entity_id=$2 and action='contact_table_role_default.saved'",
            [org, standard],
          );
          expect(audit.rows[0].n).toBe(1);
          await db.query(
            "update role_permissions set scope='own' where organization_id=$1 and role_id=$2 and permission_key='contacts.read'",
            [org, managerRole],
          );
          await db.query(
            "update role_permissions set scope='all' where organization_id=$1 and role_id=$2 and permission_key='contacts.read'",
            [org, narrow],
          );
          await db.query("set local role authenticated");
          await jwt(manager);
          await expectDbError(db, rpc, [org, "save", narrow, JSON.stringify(layout)], /permission/i);
          await jwt(reader);
          expect((await call("read")).layout.order).toEqual(["owner_name"]);
          await jwt(admin);
          expect(await call("clear", standard)).toBeNull();
          await jwt(reader);
          expect((await call("read")).layout).toBeNull();
        },
      );
    });
  },
);
