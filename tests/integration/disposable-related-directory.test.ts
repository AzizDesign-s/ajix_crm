import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { closePool, expectDbError, orgId, TEST_DATABASE_URL, userId, withSetup } from "./db-helpers";

const url = TEST_DATABASE_URL ? new URL(TEST_DATABASE_URL) : null;
afterAll(closePool);
describe.skipIf(!url || !["localhost", "127.0.0.1", "[::1]"].includes(url.hostname) || Boolean(url.search))(
  "linked workspace directory summaries",
  () => {
    it("applies exact parent, tenant, child scope, field rules, and caps related records", async () => {
      const org = await orgId("falcon-interiors");
      const foreign = await orgId("oasis-realty");
      const actor = await userId("manager@falcon.dev");
      const peer = await userId("owner@falcon.dev");
      const [company, otherParent, contact, deletedContact, peerContact, deal, unlinked, quote] = Array.from(
        { length: 8 },
        () => randomUUID(),
      );
      let role: string;
      await withSetup(
        async (db) => {
          role = (
            await db.query("select role_id from organization_memberships where user_id=$1 and organization_id=$2", [
              actor,
              org,
            ])
          ).rows[0].role_id;
          for (const area of ["contacts", "companies", "deals", "quotations"]) {
            await db.query(
              "insert into role_permissions(organization_id,role_id,permission_key,scope) values($1,$2,$3,'own') on conflict(role_id,permission_key) do update set scope='own'",
              [org, role, area + ".read"],
            );
          }
          for (const [entity, field] of [
            ["deal", "value"],
            ["contact", "first_name"],
            ["quotation", "pricing"],
          ]) {
            await db.query(
              "insert into field_permissions(organization_id,role_id,entity,field,access) values($1,$2,$3,$4,'hidden') on conflict(role_id,entity,field) do update set access='hidden'",
              [org, role, entity, field],
            );
          }
          await db.query(
            "insert into companies(id,organization_id,owner_id,name) values($1,$2,$3,'QA Company'),($4,$2,$5,'QA Foreign scope')",
            [company, org, actor, otherParent, peer],
          );
          await db.query(
            "insert into contacts(id,organization_id,owner_id,company_id,first_name,email,deleted_at) values($1,$2,$3,$4,'QA Contact','synthetic@example.invalid',null),($5,$2,$3,$4,'QA deleted',null,now()),($6,$2,$7,$4,'QA peer',null,null)",
            [contact, org, actor, company, deletedContact, peerContact, peer],
          );
          const stage = (
            await db.query(
              "select pipeline_id,id from pipeline_stages where organization_id=$1 and kind='open' limit 1",
              [org],
            )
          ).rows[0];
          await db.query(
            "insert into deals(id,organization_id,owner_id,name,company_id,contact_id,pipeline_id,stage_id,value) values($1,$2,$3,'QA Deal',$4,$5,$6,$7,500),($8,$2,$3,'QA Unlinked',null,null,$6,$7,0)",
            [deal, org, actor, company, contact, stage.pipeline_id, stage.id, unlinked],
          );
          await db.query(
            "insert into quotations(id,organization_id,owner_id,company_id,contact_id,quote_number,title,currency) values($1,$2,$3,$4,$5,'QA-LINK','Synthetic private title','AED')",
            [quote, org, actor, company, contact],
          );
        },
        { email: "manager@falcon.dev" },
        async (db) => {
          const read = async (parent: string, id: string) =>
            (await db.query("select public.workspace_related_records($1,$2,$3) data", [org, parent, id])).rows[0].data;
          const summary = await read("companies", company!);
          expect(summary.contacts).toEqual([{ id: contact, archived: false }]);
          expect(summary.deals).toEqual([expect.objectContaining({ id: deal, name: "QA Deal" })]);
          expect(summary.deals[0]).not.toHaveProperty("value");
          expect(summary.quotations).toEqual([expect.objectContaining({ id: quote, quote_number: "QA-LINK" })]);
          expect(summary.quotations[0]).not.toHaveProperty("title");
          expect(summary.quotations[0]).not.toHaveProperty("currency");
          expect(await read("contacts", contact!)).toEqual({ deals: summary.deals, quotations: summary.quotations });
          await expectDbError(
            db,
            "select public.workspace_related_records($1,'companies',$2)",
            [org, otherParent],
            /permission/i,
          );
          await expectDbError(
            db,
            "select public.workspace_related_records($1,'companies',$2)",
            [foreign, company],
            /permission/i,
          );
          await expectDbError(
            db,
            "select public.workspace_related_records($1,'contacts',$2)",
            [org, deletedContact],
            /permission/i,
          );
          await db.query("reset role");
          await db.query(
            "insert into field_permissions(organization_id,role_id,entity,field,access) values($1,$2,'deal','company_id','hidden') on conflict(role_id,entity,field) do update set access='hidden'",
            [org, role],
          );
          await db.query("set local role authenticated");
          expect(await read("companies", company!)).not.toHaveProperty("deals");
          expect((await read("contacts", contact!)).deals).toHaveLength(1);
          await db.query("reset role");
          await db.query(
            "insert into contacts(organization_id,owner_id,company_id,first_name) select $1,$2,$3,'Extra QA ' || g from generate_series(1,8) g",
            [org, actor, company],
          );
          await db.query(
            "delete from role_permissions where organization_id=$1 and role_id=$2 and permission_key='quotations.read'",
            [org, role],
          );
          await db.query("set local role authenticated");
          const bounded = await read("companies", company!);
          expect(bounded.contacts).toHaveLength(6);
          expect(bounded).not.toHaveProperty("quotations");
          await db.query("set local role anon");
          await expectDbError(
            db,
            "select public.workspace_related_records($1,'companies',$2)",
            [org, company],
            /permission/i,
          );
        },
      );
    });
  },
);
