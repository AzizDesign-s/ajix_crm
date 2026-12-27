import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { closePool, orgId, TEST_DATABASE_URL, userId, withSetup } from "./db-helpers";

const target = TEST_DATABASE_URL ? new URL(TEST_DATABASE_URL) : null;
afterAll(closePool);
describe.skipIf(
  !target ||
    target.hostname !== "127.0.0.1" ||
    target.port !== "55439" ||
    target.pathname !== "/ajix_email_recipient_final_qa" ||
    Boolean(target.search),
)("exact email recipient authorization", () => {
  it("proves only current scoped recipients and suppresses opted-out primary, alternate and linked-lead paths", async () => {
    const org = await orgId("falcon-interiors"),
      foreign = await orgId("oasis-realty");
    const actor = await userId("sara@falcon.dev"),
      peer = await userId("owner@falcon.dev");
    const contact = randomUUID(),
      contactOutside = randomUUID(),
      deleted = randomUUID(),
      suppressed = randomUUID(),
      lead = randomUUID(),
      archived = randomUUID(),
      source = randomUUID(),
      template = randomUUID(),
      wrongTemplate = randomUUID();
    const address = "qa-owned@example.invalid",
      leadAddress = "qa-lead@example.invalid";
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
          ["communication.send", "all"],
          ["contacts.read", "own"],
          ["leads.read", "own"],
        ])
          await db.query(
            "insert into public.role_permissions(organization_id,role_id,permission_key,scope) values($1,$2,$3,$4) on conflict (role_id,permission_key) do update set scope=excluded.scope",
            [org, role, key, scope],
          );
        const status =
          (
            await db.query("select id from public.lead_statuses where organization_id=$1 and category='open' limit 1", [
              org,
            ])
          ).rows[0]?.id ??
          (await db.query("select id from public.lead_statuses where organization_id=$1 limit 1", [org])).rows[0].id;
        await db.query(
          "insert into public.leads(id,organization_id,owner_id,status_id,first_name,email,archived_at) values($1,$2,$3,$4,'QA Lead',$5,null),($6,$2,$3,$4,'QA Archived','qa-archived@example.invalid',now()),($7,$2,$3,$4,'QA Source','qa-source@example.invalid',null)",
          [lead, org, actor, status, leadAddress, archived, source],
        );
        await db.query(
          "insert into public.contacts(id,organization_id,owner_id,first_name,email,deleted_at,do_not_contact,emails,source_lead_id) values($1,$2,$3,'QA Owned',$4,null,false,'[]',null),($5,$2,$6,'QA Outside','qa-outside@example.invalid',null,false,'[]',null),($7,$2,$3,'QA Deleted','qa-deleted@example.invalid',now(),false,'[]',null),($8,$2,$6,'QA Suppressed','qa-blocked@example.invalid',null,true,$9,$10)",
          [
            contact,
            org,
            actor,
            address,
            contactOutside,
            peer,
            deleted,
            suppressed,
            JSON.stringify(["QA-Alternate@Example.Invalid"]),
            source,
          ],
        );
        await db.query(
          "insert into public.email_templates(id,organization_id,name,subject,body) values($1,$2,'QA proof','Title','Body'),($3,$4,'QA foreign proof','Title','Body')",
          [template, org, wrongTemplate, foreign],
        );
      },
      { email: "sara@falcon.dev" },
      async (db) => {
        const sql = "select public.workspace_email_recipient_check($1,$2,$3,$4,$5) d";
        const check = async (
          to: string,
          l: string | null = null,
          c: string | null = null,
          t: string | null = null,
          tenant = org,
        ) => (await db.query(sql, [tenant, to, l, c, t])).rows[0].d;
        expect(await check(" QA-Owned@EXAMPLE.INVALID ", null, contact, template)).toMatchObject({
          to: address,
          firstName: "QA Owned",
        });
        expect(await check(leadAddress, lead)).toMatchObject({ to: leadAddress, firstName: "QA Lead" });
        expect(await check("external-qa@example.invalid")).toMatchObject({
          to: "external-qa@example.invalid",
          firstName: null,
          company: null,
        });
        for (const [to, leadId, contactId, templateId, tenantId] of [
          [address, lead, null, null, org],
          ["different@example.invalid", null, contact, null, org],
          ["qa-outside@example.invalid", null, contactOutside, null, org],
          ["qa-deleted@example.invalid", null, deleted, null, org],
          ["qa-archived@example.invalid", archived, null, null, org],
          ["qa-source@example.invalid", source, null, null, org],
          ["qa-blocked@example.invalid", null, suppressed, null, org],
          ["qa-blocked@example.invalid", null, null, null, org],
          ["qa-alternate@example.invalid", null, null, null, org],
          [address, lead, contact, null, org],
          [address, null, contact, wrongTemplate, org],
          [address, null, contact, null, foreign],
        ] as const)
          expect(await check(to, leadId, contactId, templateId, tenantId)).toBeNull();
        const options = "select public.workspace_email_recipient_options($1) d";
        const visible = (await db.query(options, [org])).rows[0].d as { id: string }[];
        expect(visible.map((r) => r.id)).toEqual(expect.arrayContaining([contact, lead]));
        for (const denied of [contactOutside, deleted, suppressed, archived, source])
          expect(visible.map((r) => r.id)).not.toContain(denied);
        await db.query("reset role");
        await db.query(
          "insert into public.field_permissions(organization_id,role_id,entity,field,access) values($1,$2,'lead','description','hidden'),($1,$2,'contact','email','hidden') on conflict(role_id,entity,field) do update set access=excluded.access",
          [org, role],
        );
        await db.query("set local role authenticated");
        expect((await db.query("select id from public.leads where id=$1", [lead])).rows).toEqual([]);
        expect(await check(leadAddress, lead)).toMatchObject({ to: leadAddress });
        expect(await check(address, null, contact)).toBeNull();
        expect((await db.query(options, [org])).rows[0].d.map((r: { id: string }) => r.id)).not.toContain(contact);
        await db.query("reset role");
        await db.query("update public.leads set email='qa-updated@example.invalid' where id=$1", [lead]);
        await db.query("set local role authenticated");
        expect(await check(leadAddress, lead)).toBeNull();
        expect(await check("qa-updated@example.invalid", lead)).toMatchObject({ to: "qa-updated@example.invalid" });
        await db.query("reset role");
        await db.query(
          "delete from public.field_permissions where organization_id=$1 and role_id=$2 and entity='contact' and field='email'",
          [org, role],
        );
        await db.query(
          "insert into public.field_permissions(organization_id,role_id,entity,field,access) values($1,$2,'lead','last_name','hidden'),($1,$2,'contact','extra_emails','hidden') on conflict(role_id,entity,field) do update set access=excluded.access",
          [org, role],
        );
        await db.query("set local role authenticated");
        expect(await check("qa-updated@example.invalid", lead)).toBeNull();
        expect(await check(address, null, contact)).toBeNull();
      },
    );
  });
});
