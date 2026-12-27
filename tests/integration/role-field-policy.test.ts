import { afterAll, describe, expect, it } from "vitest";
import { asUser, closePool, expectDbError, orgId, TEST_DATABASE_URL, userId } from "./db-helpers";

const host = TEST_DATABASE_URL ? new URL(TEST_DATABASE_URL).hostname : "";
const enabled = Boolean(TEST_DATABASE_URL && ["localhost", "127.0.0.1", "[::1]"].includes(host));
afterAll(closePool);

describe.skipIf(!enabled)("organization role field delegation", () => {
  it("keeps role and field mutations atomic and enforces existing target rank", async () => {
    const org = await orgId("falcon-interiors");
    const manager = await userId("manager@falcon.dev");
    await asUser({ email: "owner@falcon.dev" }, async (db) => {
      const actorRole = (
        await db.query("select id from organization_roles where organization_id=$1 and key='manager'", [org])
      ).rows[0].id;
      const existing = (
        await db.query(
          "select permission_key as key,scope from role_permissions where role_id=$1 and permission_key<>'roles.manage'",
          [actorRole],
        )
      ).rows;
      const rules = JSON.stringify([{ entity: "lead", field: "email", access: "hidden" }]);
      await db.query("select save_role_with_fields($1,$2,'Manager',null,50,$3::jsonb,$4::jsonb)", [
        org,
        actorRole,
        JSON.stringify([...existing, { key: "roles.manage", scope: "all" }]),
        rules,
      ]);
      const target = (
        await db.query("select save_role_with_fields($1,null,'Restricted role',null,20,'[]'::jsonb,$2::jsonb) id", [
          org,
          rules,
        ])
      ).rows[0].id;
      const high = (await db.query("select save_role($1,null,'Higher role',null,60,'[]'::jsonb) id", [org])).rows[0].id;
      await db.query("select set_config('request.jwt.claims',$1,true)", [
        JSON.stringify({ sub: manager, role: "authenticated", aal: "aal2" }),
      ]);

      await expectDbError(
        db,
        "select save_role_with_fields($1,$2,'Should roll back',null,20,$3::jsonb,'[]'::jsonb)",
        [org, target, JSON.stringify([{ key: "leads.read", scope: "team" }])],
        /field access beyond/,
      );
      expect((await db.query("select name from organization_roles where id=$1", [target])).rows[0].name).toBe(
        "Restricted role",
      );
      expect(
        (await db.query("select access from field_permissions where role_id=$1 and field='email'", [target])).rows[0]
          .access,
      ).toBe("hidden");
      expect((await db.query("select permission_key from role_permissions where role_id=$1", [target])).rows).toEqual(
        [],
      );
      await expectDbError(
        db,
        "select save_field_permissions($1,$2,$3::jsonb)",
        [org, target, JSON.stringify([{ entity: "lead", field: "email", access: "read" }])],
        /field access beyond/,
      );
      await expectDbError(
        db,
        "select save_field_permissions($1,$2,$3::jsonb)",
        [org, high, rules],
        /permission|forbidden/i,
      );
      await db.query("select save_role_with_fields($1,$2,'Updated safely',null,20,'[]'::jsonb,$3::jsonb)", [
        org,
        target,
        rules,
      ]);
      expect((await db.query("select name from organization_roles where id=$1", [target])).rows[0].name).toBe(
        "Updated safely",
      );
      const denied = await db.query("delete from organization_roles where id=$1 returning id", [high]);
      expect(denied.rowCount).toBe(0);
    });
  });
});
