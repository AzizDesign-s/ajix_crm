import { afterAll, describe, expect, it } from "vitest";
import { closePool, expectDbError, orgId, userId, TEST_DATABASE_URL, withSetup } from "./db-helpers";
afterAll(closePool);
describe.skipIf(!TEST_DATABASE_URL)("scoped activity details", () => {
  it("returns exact authorized activity fields but not an out-of-scope parent link or foreign activity", async () => {
    const org = await orgId("falcon-interiors"),
      other = await orgId("oasis-realty"),
      actor = await userId("sara@falcon.dev"),
      owner = await userId("owner@falcon.dev");
    let activity = "",
      company = "",
      peer = "";
    await withSetup(
      async (db) => {
        company = (
          await db.query(
            "update public.companies set owner_id=$2 where id=(select id from public.companies where organization_id=$1 and deleted_at is null limit 1) returning id",
            [org, owner],
          )
        ).rows[0].id;
        activity = (
          await db.query(
            "update public.activities set subject='QA Activity Detail',description='Synthetic notes',owner_id=$2,company_id=$3 where id=(select id from public.activities where organization_id=$1 and owner_id=$2 and deleted_at is null limit 1) returning id",
            [org, actor, company],
          )
        ).rows[0].id;
        peer = (
          await db.query(
            "select id from public.activities where organization_id=$1 and owner_id<>$2 and deleted_at is null limit 1",
            [org, actor],
          )
        ).rows[0].id;
        for (const permission of ["activities.read", "companies.read"]) {
          await db.query(
            "insert into public.role_permissions(organization_id,role_id,permission_key,scope) select organization_id,role_id,$3,'own' from public.organization_memberships where organization_id=$1 and user_id=$2 on conflict(role_id,permission_key) do update set scope=excluded.scope",
            [org, actor, permission],
          );
        }
      },
      { email: "sara@falcon.dev" },
      async (db) => {
        const sql = "select public.workspace_activity_detail($1,$2) result";
        const detail = (await db.query(sql, [org, activity])).rows[0].result;
        expect(detail.record).toMatchObject({ subject: "QA Activity Detail", description: "Synthetic notes" });
        expect(detail.record).not.toHaveProperty("company_id");
        expect(detail.related.some((r: { id: string }) => r.id === company)).toBe(false);
        await expectDbError(db, sql, [other, activity], /forbid|permission/i);
        await expectDbError(db, sql, [org, peer], /forbid|permission/i);
        await db.query("select set_config('request.jwt.claims',$1,true)", [
          JSON.stringify({ sub: owner, role: "authenticated", aal: "aal2" }),
        ]);
        const ownerDetail = (await db.query(sql, [org, activity])).rows[0].result;
        expect(ownerDetail.related).toContainEqual(expect.objectContaining({ kind: "company", id: company }));
      },
    );
  });
});
