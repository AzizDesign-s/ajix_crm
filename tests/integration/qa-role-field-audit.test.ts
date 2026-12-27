import { afterAll, describe, expect, it } from "vitest";
import { closePool, expectDbError, orgId, TEST_DATABASE_URL, withSetup } from "./db-helpers";
const target = TEST_DATABASE_URL ? new URL(TEST_DATABASE_URL) : null;
afterAll(closePool);
describe.skipIf(
  !target ||
    target.hostname !== "127.0.0.1" ||
    target.port !== "55422" ||
    target.pathname !== "/postgres" ||
    Boolean(target.search),
)("isolated role field audit", () => {
  it("records exact effective field deltas for atomic save and direct field save, never emitting no-op delta", async () => {
    const org = await orgId("falcon-interiors");
    await withSetup(
      async () => {},
      { email: "owner@falcon.dev", aal: "aal2" },
      async (db) => {
        const role = (
          await db.query("select public.save_role_with_fields($1,null,'QA rollback field audit',null,20,$2,$3) id", [
            org,
            JSON.stringify([{ key: "leads.read", scope: "own" }]),
            JSON.stringify([{ entity: "lead", field: "email", access: "hidden" }]),
          ])
        ).rows[0].id;
        const history = async () =>
          (
            await db.query(
              "select changes from audit_logs where organization_id=$1 and entity_id=$2 and action='role.field_access_changed' order by created_at,id",
              [org, role],
            )
          ).rows.map((x) => x.changes);
        expect(await history()).toEqual([{ field_access: { "lead.email": { from: "edit", to: "hidden" } } }]);
        await db.query("select public.save_field_permissions($1,$2,$3)", [
          org,
          role,
          JSON.stringify([{ entity: "lead", field: "email", access: "read" }]),
        ]);
        expect(await history()).toEqual(
          expect.arrayContaining([{ field_access: { "lead.email": { from: "hidden", to: "read" } } }]),
        );
        await db.query("select public.save_field_permissions($1,$2,$3)", [
          org,
          role,
          JSON.stringify([{ entity: "lead", field: "email", access: "read" }]),
        ]);
        expect(await history()).toHaveLength(2);
        await db.query("select public.save_field_permissions($1,$2,'[]')", [org, role]);
        expect(await history()).toEqual(
          expect.arrayContaining([{ field_access: { "lead.email": { from: "read", to: "edit" } } }]),
        );
        expect(await history()).toHaveLength(3);
        await expectDbError(
          db,
          "select public.save_role_with_fields($1,$2,'QA rollback field audit',null,20,$3,$4)",
          [
            org,
            role,
            JSON.stringify([{ key: "leads.read", scope: "all" }]),
            JSON.stringify([{ entity: "invalid_entity", field: "email", access: "hidden" }]),
          ],
          /check constraint|invalid/i,
        );
        const grants = await db.query(
          "select scope from role_permissions where organization_id=$1 and role_id=$2 and permission_key='leads.read'",
          [org, role],
        );
        expect(grants.rows).toEqual([{ scope: "own" }]);
        expect(await history()).toHaveLength(3);
      },
    );
  });
});
