import { afterAll, describe, expect, it } from "vitest";
import { closePool, expectDbError, orgId, TEST_DATABASE_URL, userId, withSetup } from "./db-helpers";
const url = TEST_DATABASE_URL ? new URL(TEST_DATABASE_URL) : null;
const enabled =
  process.env.AJIX_DISPOSABLE_LEAD_AGE === "1" &&
  url?.hostname === "127.0.0.1" &&
  url.port === "55439" &&
  url.pathname === "/ajix_lead_age_qa" &&
  !url.search;
afterAll(closePool);
describe.skipIf(!enabled)("scoped lead creation age drill-down", () => {
  it("excludes young and inactive leads, restricts owned and hidden-owner views", async () => {
    const org = await orgId("falcon-interiors"),
      foreign = await orgId("oasis-realty");
    const sara = await userId("sara@falcon.dev"),
      owner = await userId("owner@falcon.dev");
    let own: string, none: string, young: string, archived: string, converted: string;
    await withSetup(
      async (db) => {
        const create = async (o: string | null, days: number, mode: string) =>
          (
            await db.query(
              `insert into public.leads(organization_id,first_name,status_id,owner_id,created_at,archived_at,converted_at)
     select $1,'Synthetic lead age',id,$2,statement_timestamp()-make_interval(days=>$3)-interval '1 hour',
     case when $4='archived' then now() end,case when $4='converted' then now() end
     from public.lead_statuses where organization_id=$1 and category='open' limit 1 returning id`,
              [org, o, days, mode],
            )
          ).rows[0].id;
        own = await create(sara, 15, "open");
        none = await create(null, 18, "open");
        young = await create(sara, 6, "open");
        archived = await create(null, 20, "archived");
        converted = await create(null, 22, "converted");
        await db.query(
          `insert into public.role_permissions(organization_id,role_id,permission_key,scope)
   select organization_id,role_id,'leads.read','own' from public.organization_memberships where organization_id=$1 and user_id=$2
   on conflict(role_id,permission_key) do update set scope='own'`,
          [org, sara],
        );
        await db.query(
          `insert into public.field_permissions(organization_id,role_id,entity,field,access)
   select organization_id,role_id,'lead','owner_id','hidden' from public.organization_memberships where organization_id=$1 and user_id=$2
   on conflict(role_id,entity,field) do update set access='hidden'`,
          [org, sara],
        );
      },
      { email: "owner@falcon.dev" },
      async (db) => {
        const sql = "select public.workspace_lead_age($1,$2,$3,$4) data";
        const rows = async (days: number, unassigned: boolean) =>
          (await db.query(sql, [org, days, unassigned, 1])).rows[0].data.rows as { id: string; age_days: number }[];
        const regular = await rows(14, false);
        expect(regular.find((x) => x.id === own)?.age_days).toBe(15);
        expect(regular.find((x) => x.id === none)?.age_days).toBe(18);
        expect(regular.some((x) => [young, archived, converted].includes(x.id))).toBe(false);
        expect((await rows(14, true)).find((x) => x.id === none)).toBeDefined();
        expect((await rows(14, true)).find((x) => x.id === own)).toBeUndefined();
        expect((await rows(30, false)).find((x) => x.id === own)).toBeUndefined();
        await expectDbError(db, sql, [foreign, 14, false, 1], /permission/i);
        await expectDbError(db, sql, [org, 13, false, 1], /permission/i);
        await db.query("select set_config('request.jwt.claims',$1,true)", [
          JSON.stringify({ sub: sara, role: "authenticated", aal: "aal1" }),
        ]);
        expect((await rows(14, false)).find((x) => x.id === own)).toBeDefined();
        expect((await rows(14, false)).find((x) => x.id === none)).toBeUndefined();
        await expectDbError(db, sql, [org, 14, true, 1], /permission/i);
        await db.query("select set_config('request.jwt.claims',$1,true)", [
          JSON.stringify({ sub: owner, role: "authenticated", aal: "aal1" }),
        ]);
      },
    );
  });
});
