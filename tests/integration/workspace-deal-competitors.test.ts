import { afterAll, describe, expect, it } from "vitest";
import { closePool, orgId, TEST_DATABASE_URL, userId, withSetup } from "./db-helpers";
const suite = TEST_DATABASE_URL ? describe : describe.skip;
afterAll(closePool);
suite("deal competitor metadata", () => {
  it("saves unique names through the current owner authority, retains revisions, and supports clearing", async () => {
    const org = await orgId("falcon-interiors");
    let deal = "";
    await withSetup(
      async (db) => {
        deal = (
          await db.query(
            "select d.id from public.deals d where d.organization_id=$1 and d.deleted_at is null and not exists(select 1 from private.workspace_deal_competitors c where c.organization_id=d.organization_id and c.deal_id=d.id) order by d.id limit 1",
            [org],
          )
        ).rows[0].id;
      },
      { email: "owner@falcon.dev", aal: "aal2" },
      async (db) => {
        const read = async () =>
          (await db.query("select public.workspace_deal_competitors($1,$2) v", [org, deal])).rows[0].v;
        const save = async (revision: number, names: string[]) =>
          (await db.query("select public.save_workspace_deal_competitors($1,$2,$3,$4) v", [org, deal, revision, names]))
            .rows[0].v;
        expect(await read()).toMatchObject({ names: [], revision: 0, editable: true });
        expect(await save(0, ["QA Rival", "qa rival"])).toBe("invalid");
        expect(await save(0, ["QA Rival", "QA Other"])).toBe("saved");
        expect(await read()).toMatchObject({ names: ["QA Rival", "QA Other"], revision: 1 });
        expect(await save(0, ["Stale"])).toBe("conflict");
        expect(await save(1, ["QA Rival", "QA Other"])).toBe("unchanged");
        expect(await save(1, [])).toBe("saved");
        expect(await read()).toMatchObject({ names: [], revision: 2 });
      },
    );
  });

  it("honors current own-record and read-only competitor field permissions", async () => {
    const org = await orgId("falcon-interiors"),
      actor = await userId("sara@falcon.dev");
    let own = "",
      role = "";
    await withSetup(
      async (db) => {
        role = (
          await db.query(
            "insert into public.organization_roles(organization_id,key,name,rank) values($1,'qa_competitors_read','QA competitors read',5) returning id",
            [org],
          )
        ).rows[0].id;
        await db.query(
          "insert into public.role_permissions(organization_id,role_id,permission_key,scope) values($1,$2,'deals.read','own'),($1,$2,'deals.update','own')",
          [org, role],
        );
        await db.query(
          "update public.organization_memberships set role_id=$1 where organization_id=$2 and user_id=$3",
          [role, org, actor],
        );
        own = (
          await db.query(
            "select d.id from public.deals d where d.organization_id=$1 and d.owner_id=$2 and d.deleted_at is null and not exists(select 1 from private.workspace_deal_competitors c where c.organization_id=d.organization_id and c.deal_id=d.id) order by d.id limit 1",
            [org, actor],
          )
        ).rows[0].id;
        await db.query(
          "insert into private.workspace_deal_competitors(organization_id,deal_id,names) values($1,$2,array['QA Competitor'])",
          [org, own],
        );
        await db.query(
          "insert into public.field_permissions(organization_id,role_id,entity,field,access) values($1,$2,'deal','competitors','read')",
          [org, role],
        );
      },
      { email: "sara@falcon.dev", aal: "aal2" },
      async (db) => {
        expect(
          (await db.query("select public.workspace_deal_competitors($1,$2) v", [org, own])).rows[0].v,
        ).toMatchObject({ names: ["QA Competitor"], editable: false });
      },
    );
  });
});
