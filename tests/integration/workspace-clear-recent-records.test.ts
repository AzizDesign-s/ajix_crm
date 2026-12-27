import { afterAll, describe, expect, it } from "vitest";
import { closePool, orgId, TEST_DATABASE_URL, userId, withSetup } from "./db-helpers";
const url = TEST_DATABASE_URL ? new URL(TEST_DATABASE_URL) : null;
const enabled =
  url?.hostname === "127.0.0.1" &&
  url.port === "55439" &&
  url.pathname === "/ajix_workspace_full_1348_qa" &&
  !url.search;
afterAll(closePool);
describe.skipIf(!enabled)("workspace recent history reset", () => {
  it("clears only personal recently viewed metadata and preserves favorites", async () => {
    const org = await orgId("falcon-interiors");
    const otherOrg = await orgId("oasis-realty");
    const actor = await userId("owner@falcon.dev");
    const otherActor = await userId("sara@falcon.dev");
    let lead = "";
    let otherLead = "";
    await withSetup(
      async (db) => {
        lead = (
          await db.query("select id from public.leads where organization_id=$1 and deleted_at is null limit 1", [org])
        ).rows[0].id;
        await db.query(
          "insert into public.recently_viewed(organization_id,user_id,entity_type,entity_id,label) values($1,$2,'lead',$3,'QA clear recent'),($1,$4,'lead',$3,'QA other recent') on conflict(user_id,entity_type,entity_id) do nothing",
          [org, actor, lead, otherActor],
        );
        otherLead = (
          await db.query("select id from public.leads where organization_id=$1 and deleted_at is null limit 1", [
            otherOrg,
          ])
        ).rows[0].id;
        await db.query(
          "insert into public.recently_viewed(organization_id,user_id,entity_type,entity_id,label) values($1,$2,'lead',$3,'QA prior workspace history') on conflict do nothing",
          [otherOrg, actor, otherLead],
        );
        await db.query(
          "insert into public.favorites(organization_id,user_id,entity_type,entity_id) values($1,$2,'lead',$3) on conflict do nothing",
          [org, actor, lead],
        );
      },
      { email: "owner@falcon.dev", aal: "aal2" },
      async (db) => {
        const list = "select public.workspace_record_bookmarks($1,'list',null,null) result";
        const cleared = "select public.workspace_clear_recent_records($1) result";
        expect((await db.query(list, [org])).rows[0].result.recent).toContainEqual(
          expect.objectContaining({ id: lead }),
        );
        expect((await db.query(cleared, [org])).rows[0].result).toBe(true);
        const after = (await db.query(list, [org])).rows[0].result;
        expect(after.recent).toEqual([]);
        expect(after.favorites).toContainEqual(expect.objectContaining({ id: lead }));
        expect((await db.query(cleared, [org])).rows[0].result).toBe(true);
        await db.query("reset role");
        expect(
          (
            await db.query(
              "select count(*)::int n from public.recently_viewed where organization_id=$1 and user_id=$2 and entity_id=$3",
              [otherOrg, actor, otherLead],
            )
          ).rows[0].n,
        ).toBe(1);
        expect(
          (
            await db.query(
              "select count(*)::int n from public.recently_viewed where organization_id=$1 and user_id=$2 and entity_id=$3",
              [org, otherActor, lead],
            )
          ).rows[0].n,
        ).toBe(1);
        expect(
          (await db.query("select count(*)::int n from public.leads where organization_id=$1 and id=$2", [org, lead]))
            .rows[0].n,
        ).toBe(1);
      },
    );
  });
});
