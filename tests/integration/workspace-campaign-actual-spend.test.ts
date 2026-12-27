import { afterAll, describe, expect, it } from "vitest";
import { closePool, expectDbError, orgId, TEST_DATABASE_URL, userId, withSetup } from "./db-helpers";
const u = TEST_DATABASE_URL ? new URL(TEST_DATABASE_URL) : null;
const enabled = Boolean(
  u && u.hostname === "127.0.0.1" && !u.search && u.pathname === "/ajix_workspace_actual_spend_qa",
);
afterAll(closePool);
describe.skipIf(!enabled)("campaign actual spend and scoped cost per lead", () => {
  it("distinguishes budget from recorded spend, preserves amount/currency, and suppresses unsafe denominators", async () => {
    const org = await orgId("falcon-interiors"),
      other = await orgId("oasis-realty"),
      owner = await userId("owner@falcon.dev"),
      reader = await userId("sara@falcon.dev"),
      limited = await userId("rahul@falcon.dev");
    let campaign = "",
      empty = "",
      foreign = "",
      role = "";
    await withSetup(
      async (db) => {
        role = (
          await db.query(
            "insert into public.organization_roles(organization_id,key,name) values($1,'spend-qa','Synthetic marketing') returning id",
            [org],
          )
        ).rows[0].id;
        await db.query(
          "insert into public.role_permissions(organization_id,role_id,permission_key,scope) values($1,$2,'marketing.read','all'),($1,$2,'marketing.manage','all'),($1,$2,'leads.read','own')",
          [org, role],
        );
        await db.query(
          "update public.organization_memberships set role_id=$3 where organization_id=$1 and user_id=$2",
          [org, limited, role],
        );
        const add = async (o: string, name: string) =>
          (
            await db.query(
              "insert into public.campaigns(organization_id,name,budget) values($1,$2,9999) returning id",
              [o, name],
            )
          ).rows[0].id;
        campaign = await add(org, "Synthetic linked");
        empty = await add(org, "Synthetic empty");
        foreign = await add(other, "Synthetic foreign");
        const status = (
          await db.query(
            "select id from public.lead_statuses where organization_id=$1 and category='open' order by is_default desc,id limit 1",
            [org],
          )
        ).rows[0].id;
        await db.query("select set_config('request.jwt.claims',$1,true)", [
          JSON.stringify({ sub: owner, role: "authenticated", aal: "aal2" }),
        ]);
        for (const actor of [owner, reader, limited])
          await db.query(
            "insert into public.leads(organization_id,first_name,status_id,owner_id,campaign_id) values($1,'Synthetic attributed',$2,$3,$4)",
            [org, status, actor, campaign],
          );
      },
      { email: "owner@falcon.dev" },
      async (db) => {
        const who = async (sub: string) => {
          await db.query("set local role authenticated");
          await db.query("select set_config('request.jwt.claims',$1,true)", [
            JSON.stringify({ sub, role: "authenticated", aal: "aal1" }),
          ]);
        };
        const list = "select public.workspace_campaign_spend_summary($1,$2) v";
        const write = "select public.change_workspace_campaign_spend($1,$2,$3,$4,$5) v";
        const get = async (id = campaign) => (await db.query(list, [org, [id]])).rows[0].v[0];
        const put = async (expected: number, amount: string | null, currency: string | null, id = campaign) =>
          (await db.query(write, [org, id, expected, amount, currency])).rows[0].v;
        expect(await get()).toEqual({
          id: campaign,
          amount: null,
          currency: null,
          revision: 0,
          cost_per_lead: null,
          cost_count: null,
        });
        expect(await get(foreign)).toBeUndefined();
        expect(await put(0, "100.001", "KWD")).toBe("saved");
        expect(await get()).toEqual({
          id: campaign,
          amount: "100.001",
          currency: "KWD",
          revision: 1,
          cost_per_lead: "33.334",
          cost_count: 3,
        });
        expect(await put(0, "1", "AED")).toBe("conflict");
        await expectDbError(db, write, [org, campaign, 1, "13.111", "AED"], /invalid/i);
        await expectDbError(db, write, [other, foreign, 0, "2", "AED"], /permission/i);
        expect(await put(0, "0", "AED", empty)).toBe("saved");
        expect(await get(empty)).toMatchObject({ amount: "0.000", cost_per_lead: null, cost_count: 0 });
        await who(limited);
        expect(await get()).toMatchObject({ amount: "100.001", cost_per_lead: null, cost_count: null });
        await who(reader);
        await expectDbError(db, list, [org, [campaign]], /permission/i);
        await expectDbError(db, write, [org, campaign, 1, "123.01", "AED"], /permission/i);
        await who(owner);
        expect(await put(1, "0", "AED")).toBe("saved");
        expect(await get()).toMatchObject({ amount: "0.000", cost_per_lead: "0.00", cost_count: 3 });
        expect(await put(2, null, null)).toBe("cleared");
        expect(await get()).toMatchObject({ amount: null, currency: null, revision: 3, cost_per_lead: null });
        expect(await put(1, "3", "AED")).toBe("conflict");
        await expectDbError(db, "select * from private.workspace_campaign_spend", [], /permission/i);
        await db.query("reset role");
        expect(
          (await db.query("select budget::text from public.campaigns where id=$1", [campaign])).rows[0].budget,
        ).toBe("9999.00");
        const events = (
          await db.query(
            "select action,changes from public.audit_logs where entity_id=$1 and action like 'campaign.spend_%'",
            [campaign],
          )
        ).rows;
        expect(events).toHaveLength(3);
        expect(events.every((e) => Object.keys(e.changes).join(",") === "revision")).toBe(true);
      },
    );
  });
});
