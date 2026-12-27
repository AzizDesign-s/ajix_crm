import { afterAll, describe, expect, it } from "vitest";
import { asUser, closePool, expectDbError, orgId, TEST_DATABASE_URL, userId, withSetup } from "./db-helpers";

const url = TEST_DATABASE_URL ? new URL(TEST_DATABASE_URL) : null;
const enabled = Boolean(url && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname) && !url.search);
afterAll(closePool);

describe.skipIf(!enabled)("workspace ownership transfer", () => {
  it("requires AAL2 and confirmation, accepts only an eligible tenant admin, and preserves roles", async () => {
    const org = await orgId("falcon-interiors");
    const owner = await userId("owner@falcon.dev");
    const nextOwner = await userId("manager@falcon.dev");
    const regular = await userId("sara@falcon.dev");
    const other = await orgId("oasis-realty");
    let targetId = "";
    let regularId = "";
    let foreignId = "";
    await withSetup(
      async (db) => {
        const target = await db.query<{ id: string }>(
          "update public.organization_memberships set role_id=(select id from public.organization_roles where organization_id=$1 and key='org_admin') where organization_id=$1 and user_id=$2 returning id",
          [org, nextOwner],
        );
        targetId = target.rows[0]!.id;
        regularId = (
          await db.query<{ id: string }>(
            "select id from public.organization_memberships where organization_id=$1 and user_id=$2",
            [org, regular],
          )
        ).rows[0]!.id;
        foreignId = (
          await db.query<{ id: string }>(
            "select id from public.organization_memberships where organization_id=$1 and status='active' limit 1",
            [other],
          )
        ).rows[0]!.id;
      },
      { email: "owner@falcon.dev", aal: "aal2" },
      async (db) => {
        const originalRoles = (
          await db.query(
            "select user_id,role_id from public.organization_memberships where organization_id=$1 and user_id in ($2,$3) order by user_id",
            [org, owner, nextOwner],
          )
        ).rows;
        await expectDbError(
          db,
          "update public.organizations set owner_user_id=$1 where id=$2",
          [nextOwner, org],
          /permission denied/i,
        );
        await expectDbError(
          db,
          "select transfer_workspace_owner($1,$2,false)",
          [org, targetId],
          /permission|forbidden/i,
        );
        await expectDbError(
          db,
          "select transfer_workspace_owner($1,$2,true)",
          [org, regularId],
          /active full-license administrator/i,
        );
        await expectDbError(
          db,
          "select transfer_workspace_owner($1,$2,true)",
          [org, foreignId],
          /active full-license administrator/i,
        );
        const options = (await db.query("select workspace_owner_transfer_options($1) as value", [org])).rows[0]!.value;
        expect(options.map((candidate: { id: string }) => candidate.id)).toEqual([targetId]);
        await db.query("select transfer_workspace_owner($1,$2,true)", [org, targetId]);
        expect(
          (await db.query("select owner_user_id from organizations where id=$1", [org])).rows[0]!.owner_user_id,
        ).toBe(nextOwner);
        expect(
          (
            await db.query(
              "select user_id,role_id from public.organization_memberships where organization_id=$1 and user_id in ($2,$3) order by user_id",
              [org, owner, nextOwner],
            )
          ).rows,
        ).toEqual(originalRoles);
        await expectDbError(
          db,
          "select transfer_workspace_owner($1,$2,true)",
          [org, targetId],
          /permission|forbidden/i,
        );
        await expectDbError(
          db,
          'select update_membership($1,\'{"status":"deactivated"}\'::jsonb)',
          [targetId],
          /Transfer workspace ownership/i,
        );
      },
    );
    await asUser({ email: "owner@falcon.dev", aal: "aal1" }, async (db) => {
      await expectDbError(db, "select transfer_workspace_owner($1,$2,true)", [org, targetId], /permission|forbidden/i);
    });
  });
});
