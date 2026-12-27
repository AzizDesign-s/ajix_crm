import { afterAll, describe, expect, it } from "vitest";
import { closePool, expectDbError, orgId, TEST_DATABASE_URL, userId, withSetup } from "./db-helpers";
const url = TEST_DATABASE_URL ? new URL(TEST_DATABASE_URL) : null;
const enabled =
  process.env.AJIX_DISPOSABLE_CAMPAIGN_PERFORMANCE === "1" &&
  url?.hostname === "127.0.0.1" &&
  url.port === "55439" &&
  url.pathname === "/ajix_campaign_performance_qa" &&
  !url.search;
afterAll(closePool);

describe.skipIf(!enabled)("workspace campaign performance", () => {
  it("counts only eligible attributed leads and keeps budget and hidden fields scoped", async () => {
    const org = await orgId("falcon-interiors"),
      other = await orgId("oasis-realty");
    const actor = await userId("sara@falcon.dev"),
      peer = await userId("rahul@falcon.dev"),
      manager = await userId("manager@falcon.dev");
    let campaign: string | undefined;
    await withSetup(
      async (db) => {
        await db.query(
          "insert into public.organization_module_entitlements(organization_id,module_key,grant_type) values($1,'marketing','grant') on conflict(organization_id,module_key) do update set grant_type='grant',expires_at=null",
          [org],
        );
        await db.query(
          "insert into public.organization_module_activations(organization_id,module_key,is_active) values($1,'marketing',true) on conflict(organization_id,module_key) do update set is_active=true",
          [org],
        );
        await db.query(
          `
      insert into public.role_permissions(organization_id,role_id,permission_key,scope)
      select organization_id,role_id,'marketing.read','all'
      from public.organization_memberships where organization_id=$1 and user_id in ($2,$3)
      on conflict(role_id,permission_key) do nothing
    `,
          [org, actor, manager],
        );
        await db.query(
          `
      insert into public.role_permissions(organization_id,role_id,permission_key,scope)
      select organization_id,role_id,'marketing.manage','all'
      from public.organization_memberships where organization_id=$1 and user_id=$2
      on conflict(role_id,permission_key) do nothing
    `,
          [org, manager],
        );
        await db.query(
          "delete from public.role_permissions p using public.organization_memberships m where m.organization_id=$1 and m.user_id=$2 and m.role_id=p.role_id and p.permission_key='marketing.manage'",
          [org, actor],
        );
        const inserted = await db.query<{ id: string }>(
          "insert into public.campaigns(organization_id,name,budget,currency) values($1,'Campaign QA',200,'AED') returning id",
          [org],
        );
        campaign = inserted.rows[0]?.id;
        if (!campaign) throw Error("Synthetic campaign missing");
        await db.query(
          `
      insert into public.leads(organization_id,first_name,owner_id,campaign_id,qualified_at,converted_at,deleted_at)
      values($1,'Own QA qualified',$2,$4,now(),null,null),($1,'Own QA converted',$2,$4,now(),now(),null),
        ($1,'Peer QA qualified',$3,$4,now(),null,null),($1,'Deleted QA',$2,$4,now(),null,now()),
        ($1,'Unattributed QA',$2,null,now(),now(),null)
    `,
          [org, actor, peer, campaign],
        );
      },
      { email: "sara@falcon.dev" },
      async (db) => {
        if (!campaign) throw Error("Synthetic campaign missing");
        const read = async (target = org) =>
          (await db.query("select public.workspace_campaign_performance($1,0,100) as data", [target])).rows[0]?.data;
        const setActor = async (id: string) => {
          await db.query("set local role authenticated");
          await db.query("select set_config('request.jwt.claims',$1,true)", [
            JSON.stringify({ sub: id, role: "authenticated", aal: "aal2" }),
          ]);
        };
        let result = await read();
        const pick = (value: typeof result) => value.rows.find((r: { id: string }) => r.id === campaign);
        expect(pick(result)).toMatchObject({
          visible_leads: 2,
          qualified_leads: 2,
          converted_leads: 1,
          planned_budget: null,
          budget_currency: null,
        });
        await expectDbError(db, "select public.workspace_campaign_performance($1)", [other], /permission/i);
        await expectDbError(db, "select budget from public.campaigns where id=$1", [campaign], /permission/i);
        expect((await db.query("select name from public.campaigns where id=$1", [campaign])).rows[0]?.name).toBe(
          "Campaign QA",
        );
        await setActor(manager);
        result = await read();
        expect(pick(result)).toMatchObject({
          visible_leads: 2,
          qualified_leads: 2,
          converted_leads: 1,
          planned_budget: 200,
          budget_currency: "AED",
        });
        await db.query("reset role");
        await db.query(
          `
      insert into public.field_permissions(organization_id,role_id,entity,field,access)
      select organization_id,role_id,'lead','qualified_at','hidden' from public.organization_memberships where organization_id=$1 and user_id=$2
      on conflict(role_id,entity,field) do update set access='hidden'
    `,
          [org, actor],
        );
        await setActor(actor);
        expect(pick(await read())).toMatchObject({ visible_leads: 2, qualified_leads: null, converted_leads: 1 });
        await db.query("reset role");
        await db.query(
          "delete from public.role_permissions p using public.organization_memberships m where m.organization_id=$1 and m.user_id=$2 and m.role_id=p.role_id and p.permission_key='leads.read'",
          [org, actor],
        );
        await setActor(actor);
        result = await read();
        expect(result.counts_available).toBe(false);
        expect(pick(result)).toMatchObject({ visible_leads: null, qualified_leads: null, converted_leads: null });
        await db.query("set local role anon");
        await expectDbError(db, "select public.workspace_campaign_performance($1)", [org], /permission/i);
      },
    );
  });
});
