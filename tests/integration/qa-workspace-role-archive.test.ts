import { afterAll, describe, expect, it } from "vitest";
import { closePool, expectDbError, orgId, TEST_DATABASE_URL, userId, withSetup } from "./db-helpers";
const target = TEST_DATABASE_URL ? new URL(TEST_DATABASE_URL) : null;
afterAll(closePool);
describe.skipIf(
  !target ||
    target.hostname !== "127.0.0.1" ||
    target.port !== "55422" ||
    target.pathname !== "/postgres" ||
    Boolean(target.search),
)("isolated role archive", () => {
  it("preserves role grants, prevents assigned or archived role changes, and restores the exact unused role", async () => {
    const [org, owner, staff] = await Promise.all([
      orgId("falcon-interiors"),
      userId("owner@falcon.dev"),
      userId("rahul@falcon.dev"),
    ]);
    await withSetup(
      async () => {},
      { email: "owner@falcon.dev", aal: "aal2" },
      async (db) => {
        const grants = JSON.stringify([{ key: "leads.read", scope: "own" }]);
        const role = (
          await db.query("select public.save_role_with_fields($1,null,'QA rollback archive',null,20,$2,'[]') id", [
            org,
            grants,
          ])
        ).rows[0].id;
        const state = async () =>
          (
            await db.query(
              "select archived_at,updated_at::text stamp from organization_roles where id=$1 and organization_id=$2",
              [role, org],
            )
          ).rows[0];
        const change = async (action: string, expected: string) =>
          (await db.query("select public.workspace_role_archive($1,$2,$3,$4) d", [org, role, action, expected])).rows[0]
            .d;
        expect(await change("archive", "2000-01-01T00:00:00Z")).toEqual({ status: "stale" });
        expect(await change("archive", (await state()).stamp)).toEqual({ status: "saved" });
        expect((await state()).archived_at).not.toBeNull();
        await expectDbError(
          db,
          "select public.save_role_with_fields($1,$2,'QA rollback archive',null,20,$3,'[]')",
          [org, role, grants],
          /permission/i,
        );
        await expectDbError(
          db,
          "select public.update_membership((select id from organization_memberships where organization_id=$1 and user_id=$2),$3)",
          [org, staff, JSON.stringify({ role_id: role })],
          /forbidden|archived|permission/i,
        );
        expect(
          (await db.query("select permission_key,scope from role_permissions where role_id=$1", [role])).rows,
        ).toEqual([{ permission_key: "leads.read", scope: "own" }]);
        expect(await change("restore", (await state()).stamp)).toEqual({ status: "saved" });
        expect((await state()).archived_at).toBeNull();
        await db.query(
          "select public.update_membership((select id from organization_memberships where organization_id=$1 and user_id=$2),$3)",
          [org, staff, JSON.stringify({ role_id: role })],
        );
        expect(await change("archive", (await state()).stamp)).toEqual({ status: "in_use" });
        expect((await state()).archived_at).toBeNull();
        const existing = (
          await db.query("select role_id from organization_memberships where organization_id=$1 and user_id=$2", [
            org,
            owner,
          ])
        ).rows[0].role_id;
        const system = (await db.query("select updated_at::text stamp from organization_roles where id=$1", [existing]))
          .rows[0];
        await expectDbError(
          db,
          "select public.workspace_role_archive($1,$2,'archive',$3)",
          [org, existing, system.stamp],
          /permission/i,
        );
      },
    );
  });
  it("blocks archive while a pending fictional invitation references the role", async () => {
    const org = await orgId("falcon-interiors");
    let role = "";
    await withSetup(
      async (db) => {
        role = (
          await db.query(
            "insert into organization_roles(organization_id,key,name,rank) values($1,'qa_role_archive_pending','QA pending archive role',20) returning id",
            [org],
          )
        ).rows[0].id;
        await db.query(
          "insert into invitations(kind,organization_id,email,role_id,token_hash) values('organization',$1,'qa-role-archive@example.test',$2,'qa-role-archive-pending-test-hash')",
          [org, role],
        );
      },
      { email: "owner@falcon.dev", aal: "aal2" },
      async (db) => {
        const stamp = (await db.query("select updated_at::text stamp from organization_roles where id=$1", [role]))
          .rows[0].stamp;
        expect(
          (await db.query("select public.workspace_role_archive($1,$2,'archive',$3) d", [org, role, stamp])).rows[0].d,
        ).toEqual({ status: "in_use" });
      },
    );
  });
});
