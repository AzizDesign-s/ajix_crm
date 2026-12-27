import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { closePool, expectDbError, orgId, TEST_DATABASE_URL, userId, withSetup } from "./db-helpers";

const target = TEST_DATABASE_URL ? new URL(TEST_DATABASE_URL) : null;
afterAll(closePool);
describe.skipIf(
  !target ||
    target.hostname !== "127.0.0.1" ||
    target.port !== "55439" ||
    target.pathname !== "/ajix_email_log_scope_qa" ||
    Boolean(target.search),
)("email history field and record privacy", () => {
  it("withholds entire linked records under current field scopes without hiding intentional manual logs", async () => {
    const org = await orgId("falcon-interiors"),
      foreign = await orgId("oasis-realty");
    const actor = await userId("sara@falcon.dev"),
      peer = await userId("owner@falcon.dev");
    const lead = randomUUID(),
      contact = randomUUID(),
      otherContact = randomUUID(),
      company = randomUUID(),
      deal = randomUUID();
    const logs = {
      manual: randomUUID(),
      lead: randomUUID(),
      contact: randomUUID(),
      multi: randomUUID(),
      deal: randomUUID(),
      wrong: randomUUID(),
      deleted: randomUUID(),
      foreign: randomUUID(),
    };
    let role = "";
    await withSetup(
      async (db) => {
        role = (
          await db.query(
            "select role_id from public.organization_memberships where organization_id=$1 and user_id=$2",
            [org, actor],
          )
        ).rows[0].role_id;
        for (const [key, scope] of [
          ["communication.read", "all"],
          ["leads.read", "own"],
          ["contacts.read", "own"],
          ["companies.read", "own"],
          ["deals.read", "own"],
        ])
          await db.query(
            "insert into public.role_permissions(organization_id,role_id,permission_key,scope) values($1,$2,$3,$4) on conflict(role_id,permission_key) do update set scope=excluded.scope",
            [org, role, key, scope],
          );
        await db.query(
          "insert into public.companies(id,organization_id,name,owner_id) values($1,$2,'QA Owned company',$3)",
          [company, org, actor],
        );
        await db.query(
          "insert into public.contacts(id,organization_id,first_name,email,owner_id,company_id) values($1,$2,'QA Own contact','qa-contact@example.invalid',$3,$4),($5,$2,'QA Peer contact','qa-peer@example.invalid',$6,null)",
          [contact, org, actor, company, otherContact, peer],
        );
        await db.query(
          "insert into public.leads(id,organization_id,status_id,first_name,email,owner_id) select $1,$2,id,'QA Lead','qa-lead@example.invalid',$3 from public.lead_statuses where organization_id=$2 and category='open' limit 1",
          [lead, org, actor],
        );
        await db.query(
          "insert into public.deals(id,organization_id,owner_id,name,pipeline_id,stage_id) select $1,$2,$3,'QA Deal',p.id,s.id from public.pipelines p join public.pipeline_stages s on s.organization_id=p.organization_id and s.pipeline_id=p.id and s.kind='open' where p.organization_id=$2 limit 1",
          [deal, org, actor],
        );
        for (const [id, tenant, l, c, d] of [
          [logs.manual, org, null, null, null],
          [logs.lead, org, lead, null, null],
          [logs.contact, org, null, contact, null],
          [logs.multi, org, lead, contact, null],
          [logs.deal, org, null, null, deal],
          [logs.wrong, org, null, otherContact, null],
          [logs.deleted, org, randomUUID(), null, null],
          [logs.foreign, foreign, null, null, null],
        ])
          await db.query(
            "insert into public.email_logs(id,organization_id,to_email,subject,body_preview,status,lead_id,contact_id,deal_id,sent_by,error) values($1,$2,'fixture@example.invalid','QA fixture subject','QA private body','sent',$3,$4,$5,$6,'QA provider details')",
            [id, tenant, l, c, d, actor],
          );
      },
      { email: "sara@falcon.dev" },
      async (db) => {
        const rpc = "select public.workspace_email_history($1) d";
        const history = async () => (await db.query(rpc, [org])).rows[0].d as Record<string, unknown>[];
        const visible = await history();
        expect(visible.map((r) => r.id)).toEqual(
          expect.arrayContaining([logs.manual, logs.lead, logs.contact, logs.multi, logs.deal]),
        );
        for (const id of [logs.wrong, logs.deleted, logs.foreign]) expect(visible.map((r) => r.id)).not.toContain(id);
        expect(visible.find((r) => r.id === logs.contact)).toMatchObject({
          subject: "QA fixture subject",
          to_email: "fixture@example.invalid",
        });
        expect(visible.find((r) => r.id === logs.manual)).not.toHaveProperty("body_preview");
        expect(visible.find((r) => r.id === logs.manual)).not.toHaveProperty("error");
        await expectDbError(db, rpc, [foreign], /permission/i);
        await db.query("reset role");
        for (const [entity, field] of [
          ["lead", "last_name"],
          ["contact", "emails"],
          ["deal", "value"],
        ])
          await db.query(
            "insert into public.field_permissions(organization_id,role_id,entity,field,access) values($1,$2,$3,$4,'hidden') on conflict(role_id,entity,field) do update set access=excluded.access",
            [org, role, entity, field],
          );
        await db.query("set local role authenticated");
        const held = await history();
        expect(held.map((r) => r.id)).toContain(logs.manual);
        for (const id of [logs.lead, logs.contact, logs.multi, logs.deal])
          expect(held.map((r) => r.id)).not.toContain(id);
        const direct = await db.query(
          "select id,subject,body_preview from public.email_logs where id=any($1::uuid[])",
          [Object.values(logs)],
        );
        expect(direct.rows.map((r) => r.id)).toEqual([logs.manual]);
        await db.query("reset role");
        await db.query(
          "delete from public.role_permissions where organization_id=$1 and role_id=$2 and permission_key='communication.read'",
          [org, role],
        );
        await db.query("set local role authenticated");
        await expectDbError(db, rpc, [org], /permission/i);
      },
    );
  });
});
