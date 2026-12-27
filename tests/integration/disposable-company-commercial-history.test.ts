import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { closePool, expectDbError, orgId, TEST_DATABASE_URL, userId, withSetup } from "./db-helpers";
const url = TEST_DATABASE_URL ? new URL(TEST_DATABASE_URL) : null;
afterAll(closePool);
describe.skipIf(!url || !["127.0.0.1", "localhost", "[::1]"].includes(url.hostname) || Boolean(url.search))(
  "company commercial history",
  () => {
    it("uses recorded wins, separate currency totals, actual quote states, exact record scope and protected fields", async () => {
      const org = await orgId("falcon-interiors"),
        foreign = await orgId("oasis-realty"),
        actor = await userId("manager@falcon.dev"),
        peer = await userId("owner@falcon.dev");
      const company = randomUUID(),
        peerCompany = randomUUID();
      let role: string;
      await withSetup(
        async (db) => {
          role = (
            await db.query("select role_id from organization_memberships where organization_id=$1 and user_id=$2", [
              org,
              actor,
            ])
          ).rows[0].role_id;
          for (const key of ["companies.read", "deals.read", "quotations.read"])
            await db.query(
              "insert into role_permissions(organization_id,role_id,permission_key,scope) values($1,$2,$3,'own') on conflict(role_id,permission_key) do update set scope='own'",
              [org, role, key],
            );
          await db.query(
            "insert into companies(id,organization_id,owner_id,name) values($1,$2,$3,'History QA'),($4,$2,$5,'Peer Company')",
            [company, org, actor, peerCompany, peer],
          );
          const stage = (
            await db.query(
              "select w.pipeline_id,w.id won,(select o.id from pipeline_stages o where o.pipeline_id=w.pipeline_id and o.kind='open' limit 1) opened from pipeline_stages w where w.organization_id=$1 and w.kind='won' limit 1",
              [org],
            )
          ).rows[0];
          const won = (
            await db.query(
              "insert into deals(organization_id,owner_id,name,pipeline_id,stage_id,company_id,currency,value,expected_close_date,deleted_at) values($1,$2,'AED 1',$3,$4,$6,'AED',100.25,current_date,null),($1,$2,'AED 2',$3,$4,$6,'AED',49.75,current_date,null),($1,$2,'USD',$3,$4,$6,'USD',100,current_date,null),($1,$2,'Open',$3,$5,$6,'AED',999,current_date,null),($1,$7,'Peer',$3,$4,$6,'AED',999,current_date,null),($1,$2,'Deleted',$3,$4,$6,'AED',999,current_date,now()),($1,$2,'Old',$3,$4,$6,'AED',999,current_date,null),($1,$2,'Unlinked',$3,$4,null,'AED',999,current_date,null) returning id,name",
              [org, actor, stage.pipeline_id, stage.won, stage.opened, company, peer],
            )
          ).rows;
          await db.query("select private.allow_workflow('deal_stage')");
          await db.query("update deals set won_at=now()-interval '7 months' where id=$1", [
            won.find((d) => d.name === "Old").id,
          ]);
          await db.query(
            "insert into quotations(organization_id,owner_id,company_id,quote_number,title,customer_status,created_at) values($1,$2,$3,'QA-NOT-SENT','QA Draft','not_sent',now()),($1,$2,$3,'QA-ACCEPTED','QA Proposal','accepted',now()),($1,$4,$3,'QA-PEER','Peer Proposal','accepted',now()),($1,$2,$3,'QA-STALE','Old Proposal','accepted',now()-interval '7 months')",
            [org, actor, company, peer],
          );
        },
        { email: "manager@falcon.dev" },
        async (db) => {
          const rpc = "select public.workspace_company_commercial_history($1,$2) d";
          const r = async (orgId = org, id = company) => (await db.query(rpc, [orgId, id])).rows[0].d;
          const month = (await db.query("select to_char(now() at time zone 'UTC','YYYY-MM') m")).rows[0].m;
          expect(await r()).toEqual({
            won: [
              { month, currency: "AED", amount: "150.00", count: 2 },
              { month, currency: "USD", amount: "100.00", count: 1 },
            ],
            quotes: [
              { status: "accepted", count: 1 },
              { status: "not_sent", count: 1 },
            ],
          });
          expect(await r(org, peerCompany)).toBeNull();
          expect(await r(foreign, company)).toBeNull();
          await db.query("reset role");
          for (const [entity, field] of [
            ["deal", "status"],
            ["quotation", "customer_status"],
          ]) {
            await db.query(
              "insert into field_permissions(organization_id,role_id,entity,field,access) values($1,$2,$3,$4,'hidden') on conflict(role_id,entity,field) do update set access='hidden'",
              [org, role, entity, field],
            );
          }
          await db.query("set local role authenticated");
          expect(await r()).toEqual({});
          await db.query("reset role");
          await db.query(
            "update field_permissions set field=case when entity='deal' then 'value' else 'pricing' end where organization_id=$1 and role_id=$2 and ((entity='deal' and field='status') or (entity='quotation' and field='customer_status'))",
            [org, role],
          );
          await db.query("set local role authenticated");
          expect(await r()).toEqual({});
          await db.query("set local role anon");
          await expectDbError(db, rpc, [org, company], /permission/i);
        },
      );
    });
  },
);
