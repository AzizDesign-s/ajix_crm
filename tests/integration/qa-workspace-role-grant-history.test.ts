import { afterAll, describe, expect, it } from "vitest";
import { asUser, closePool, expectDbError, orgId, TEST_DATABASE_URL } from "./db-helpers";

const target = TEST_DATABASE_URL ? new URL(TEST_DATABASE_URL) : null;
const enabled =
  process.env.E2E_LOCAL_AUTH_QA === "1" &&
  target?.hostname === "127.0.0.1" &&
  target.port === "55422" &&
  target.pathname === "/postgres" &&
  !target.search;
afterAll(closePool);

describe.skipIf(!enabled)("direct role grant history in isolated QA", () => {
  it("records actual scope additions, changes and removals on the exact role, not unchanged saves", async () => {
    const org = await orgId("falcon-interiors");
    await asUser({ email: "owner@falcon.dev", aal: "aal2" }, async (db) => {
      const role = (
        await db.query(
          "select public.save_role_with_fields($1,null,'QA rollback role history',null,20,$2::jsonb,'[]'::jsonb) id",
          [
            org,
            JSON.stringify([
              { key: "leads.read", scope: "own" },
              { key: "contacts.read", scope: "own" },
            ]),
          ],
        )
      ).rows[0].id;
      const read = async () =>
        (
          await db.query(
            "select changes from public.audit_logs where scope='organization' and organization_id=$1 and entity_type='organization_roles' and entity_id=$2 and action='role.permissions_changed'",
            [org, role],
          )
        ).rows.map((row) => row.changes.permission_scopes);
      expect(await read()).toEqual([
        { "leads.read": { from: null, to: "own" }, "contacts.read": { from: null, to: "own" } },
      ]);
      await db.query("select public.save_role($1,$2,'QA rollback role history',null,20,$3::jsonb)", [
        org,
        role,
        JSON.stringify([
          { key: "leads.read", scope: "team" },
          { key: "deals.read", scope: "own" },
        ]),
      ]);
      const result = await read();
      expect(result).toHaveLength(2);
      expect(result).toContainEqual({
        "leads.read": { from: "own", to: "team" },
        "contacts.read": { from: "own", to: null },
        "deals.read": { from: null, to: "own" },
      });
      await db.query("select public.save_role($1,$2,'QA rollback role history',null,20,$3::jsonb)", [
        org,
        role,
        JSON.stringify([
          { key: "leads.read", scope: "team" },
          { key: "deals.read", scope: "own" },
        ]),
      ]);
      expect(await read()).toHaveLength(2);
      await expectDbError(
        db,
        "select public.save_role($1,$2,'QA failure',null,20,$3::jsonb)",
        [org, role, JSON.stringify([{ key: "invalid.permission", scope: "own" }])],
        /Unknown permission/i,
      );
      expect(await read()).toHaveLength(2);
    });
  });
  it("keeps snapshot and audit writer unavailable directly to ordinary authenticated users", async () => {
    const org = await orgId("falcon-interiors");
    await asUser({ email: "manager@falcon.dev", aal: "aal2" }, async (db) => {
      await expectDbError(db, "select private.workspace_role_grant_snapshot($1,null)", [org], /permission denied/i);
      await expectDbError(
        db,
        "select private.audit_workspace_role_grant_delta($1,null,'{}'::jsonb)",
        [org],
        /permission denied/i,
      );
    });
  });
});
