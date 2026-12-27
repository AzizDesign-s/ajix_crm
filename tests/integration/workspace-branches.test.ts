import { afterAll, describe, expect, it } from "vitest";
import { asUser, closePool, expectDbError, orgId, TEST_DATABASE_URL, userId, withSetup } from "./db-helpers";

const url = TEST_DATABASE_URL ? new URL(TEST_DATABASE_URL) : null;
const enabled = Boolean(url && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname) && !url.search);
afterAll(closePool);

describe.skipIf(!enabled)("workspace branches", () => {
  it("isolates branch administration and prevents archiving active assignments", async () => {
    const org = await orgId("falcon-interiors");
    const other = await orgId("oasis-realty");
    const employee = await userId("sara@falcon.dev");
    const foreign = await userId("omar@oasis.dev");
    const save = "select save_workspace_branch($1,$2,$3,$4,$5,$6,$7) as id";
    let member = "";
    await withSetup(
      async (db) => {
        member = (
          await db.query<{ id: string }>(
            "select id from organization_memberships where organization_id=$1 and user_id=$2",
            [org, employee],
          )
        ).rows[0]!.id;
      },
      { email: "owner@falcon.dev", aal: "aal2" },
      async (db) => {
        await expectDbError(
          db,
          save,
          [other, null, "QA99", "Fixture branch", null, "Asia/Dubai", null],
          /forbidden|permission/i,
        );
        await expectDbError(
          db,
          save,
          [org, null, "QA99", "Fixture branch", null, "Asia/Dubai", foreign],
          /active member/i,
        );
        const id = (
          await db.query<{ id: string }>(save, [org, null, "qa99", "Fixture branch", null, "Asia/Dubai", employee])
        ).rows[0]!.id;
        expect((await db.query("select code from workspace_branches where id=$1", [id])).rows[0]!.code).toBe("QA99");
        await db.query("select assign_workspace_member_branch($1,$2,$3)", [org, member, id]);
        expect(
          (await db.query("select branch_id from organization_memberships where id=$1", [member])).rows[0]!.branch_id,
        ).toBe(id);
        await expectDbError(db, "select set_workspace_branch_archived($1,$2,true)", [org, id], /move active members/i);
        await db.query("select assign_workspace_member_branch($1,$2,null)", [org, member]);
        await db.query("select set_workspace_branch_archived($1,$2,true)", [org, id]);
        expect(
          (await db.query("select archived_at from workspace_branches where id=$1", [id])).rows[0]!.archived_at,
        ).toBeTruthy();
        await expectDbError(db, "select assign_workspace_member_branch($1,$2,$3)", [org, member, id], /active branch/i);
        await db.query("select set_workspace_branch_archived($1,$2,false)", [org, id]);
        expect(
          (await db.query("select archived_at from workspace_branches where id=$1", [id])).rows[0]!.archived_at,
        ).toBeNull();
      },
    );
    await asUser({ email: "sara@falcon.dev", aal: "aal2" }, async (db) => {
      await expectDbError(
        db,
        save,
        [org, null, "QA99", "Fixture branch", null, "Asia/Dubai", employee],
        /forbidden|permission/i,
      );
    });
  });
});
