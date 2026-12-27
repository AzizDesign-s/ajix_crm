import { afterAll, describe, expect, it } from "vitest";
import { closePool, expectDbError, orgId, TEST_DATABASE_URL, userId, withSetup } from "./db-helpers";
const url = TEST_DATABASE_URL ? new URL(TEST_DATABASE_URL) : null;
const enabled = url?.hostname === "127.0.0.1" && url.pathname === "/ajix_workspace_bookmarks_qa" && !url.search;
afterAll(closePool);
const call = "select public.workspace_record_bookmarks($1,$2,$3,$4) result";
describe.skipIf(!enabled)("permission-aware personal recent and favorite records", () => {
  it("stores trusted metadata, hides records when permission changes, isolates workspace and account", async () => {
    const org = await orgId("falcon-interiors"),
      other = await orgId("oasis-realty"),
      actor = await userId("sara@falcon.dev"),
      owner = await userId("owner@falcon.dev");
    let lead = "";
    await withSetup(
      async (db) => {
        lead = (
          await db.query(
            "update public.leads set first_name='QA Bookmark',last_name=null where id=(select id from public.leads where organization_id=$1 and owner_id=$2 and deleted_at is null limit 1) returning id",
            [org, actor],
          )
        ).rows[0].id;
        await db.query(
          "delete from public.field_permissions where organization_id=$1 and role_id=(select role_id from public.organization_memberships where organization_id=$1 and user_id=$2) and entity='lead' and field='full_name'",
          [org, actor],
        );
      },
      { email: "sara@falcon.dev" },
      async (db) => {
        await db.query(call, [org, "recent", "lead", lead]);
        expect((await db.query(call, [org, "toggle", "lead", lead])).rows[0].result).toBe(true);
        const list = (await db.query(call, [org, "list", null, null])).rows[0].result;
        expect(list.recent).toContainEqual({ kind: "lead", id: lead, label: "QA Bookmark" });
        expect(list.favorites).toContainEqual({ kind: "lead", id: lead, label: "QA Bookmark" });
        expect((await db.query(call, [org, "status", "lead", lead])).rows[0].result).toBe(true);
        await expectDbError(db, call, [other, "list", null, null], /forbid|permission/i);
        await expectDbError(db, "select label from public.recently_viewed", [], /permission/i);
        await expectDbError(db, "select entity_id from public.favorites", [], /permission/i);
        await db.query("select set_config('request.jwt.claims',$1,true)", [
          JSON.stringify({ sub: owner, role: "authenticated", aal: "aal2" }),
        ]);
        const ownerList = (await db.query(call, [org, "list", null, null])).rows[0].result;
        expect(ownerList.recent.some((r: { id: string }) => r.id === lead)).toBe(false);
        await db.query("reset role");
        await db.query(
          "insert into public.field_permissions(organization_id,role_id,entity,field,access) select organization_id,role_id,'lead','full_name','hidden' from public.organization_memberships where organization_id=$1 and user_id=$2 on conflict(role_id,entity,field) do update set access=excluded.access",
          [org, actor],
        );
        await db.query("set local role authenticated");
        await db.query("select set_config('request.jwt.claims',$1,true)", [
          JSON.stringify({ sub: actor, role: "authenticated", aal: "aal1" }),
        ]);
        const hidden = (await db.query(call, [org, "list", null, null])).rows[0].result;
        expect(hidden.recent.some((r: { id: string }) => r.id === lead)).toBe(false);
        expect(hidden.favorites.some((r: { id: string }) => r.id === lead)).toBe(false);
        expect((await db.query(call, [org, "status", "lead", lead])).rows[0].result).toBeNull();
      },
    );
  });
  it("supports product and activity bookmarks with exact tenant scope", async () => {
    const org = await orgId("falcon-interiors"),
      other = await orgId("oasis-realty");
    await withSetup(
      async () => {},
      { email: "owner@falcon.dev" },
      async (db) => {
        for (const [kind, table] of [
          ["product", "products"],
          ["activity", "activities"],
        ] as const) {
          const id = (
            await db.query(
              "select id from public." + table + " where organization_id=$1 and deleted_at is null limit 1",
              [org],
            )
          ).rows[0].id;
          await db.query(call, [org, "recent", kind, id]);
          expect((await db.query(call, [org, "toggle", kind, id])).rows[0].result).toBe(true);
          const list = (await db.query(call, [org, "list", null, null])).rows[0].result;
          expect(list.recent).toContainEqual(expect.objectContaining({ kind, id }));
          expect(list.favorites).toContainEqual(expect.objectContaining({ kind, id }));
          await expectDbError(db, call, [other, "toggle", kind, id], /forbid|permission/i);
        }
      },
    );
  });
});
