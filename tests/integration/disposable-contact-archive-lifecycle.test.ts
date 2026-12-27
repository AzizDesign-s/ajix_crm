import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { closePool, expectDbError, orgId, TEST_DATABASE_URL, userId, withSetup } from "./db-helpers";

const target = TEST_DATABASE_URL ? new URL(TEST_DATABASE_URL) : null;
const enabled =
  process.env.AJIX_DISPOSABLE_CONTACT_ARCHIVE === "1" &&
  target?.hostname === "127.0.0.1" &&
  target.port === "55439" &&
  target.pathname === "/ajix_contact_archive_20261223_v2_qa" &&
  !target.search;
afterAll(closePool);

describe.skipIf(!enabled)("reversible contact archive lifecycle on disposable PostgreSQL", () => {
  it("scopes visibility and mutation, preserves historic links, blocks new links and invalid restores", async () => {
    const org = await orgId("falcon-interiors"),
      foreignOrg = await orgId("oasis-realty");
    const owner = await userId("owner@falcon.dev"),
      manager = await userId("manager@falcon.dev");
    const own = randomUUID(),
      peer = randomUUID(),
      foreign = randomUUID(),
      deleted = randomUUID(),
      duplicate = randomUUID(),
      activity = randomUUID();
    const address = "archive-fixture-" + randomUUID() + "@example.test";
    await withSetup(
      async (db) => {
        await db.query(
          "insert into public.contacts(id,organization_id,owner_id,first_name,email,deleted_at) values($1,$2,$3,'Archive Synthetic One',$9,null),($4,$2,$5,'Archive Synthetic Peer',null,null),($6,$7,null,'Archive Synthetic Foreign',null,null),($8,$2,$3,'Archive Synthetic Deleted',null,now())",
          [own, org, manager, peer, owner, foreign, foreignOrg, deleted, address],
        );
        await db.query(
          "insert into public.activities(id,organization_id,owner_id,type,subject,contact_id) values($1,$2,$3,'task','Synthetic old relationship',$4)",
          [activity, org, manager, own],
        );
        await db.query(
          "insert into public.role_permissions(organization_id,role_id,permission_key,scope) select organization_id,role_id,x,'own' from public.organization_memberships cross join unnest(array['contacts.read','contacts.update','activities.read','activities.create','activities.update','communication.read','communication.send']) x where organization_id=$1 and user_id=$2 on conflict(role_id,permission_key) do update set scope='own'",
          [org, manager],
        );
      },
      { email: "manager@falcon.dev" },
      async (db) => {
        const read = async (id: string) =>
          (await db.query("select public.workspace_contact_archive_state($1,$2) result", [org, id])).rows[0].result;
        const list = async () =>
          (await db.query("select public.workspace_archived_contacts($1) result", [org])).rows[0].result;
        const change = async (id: string, revision: string, archive: boolean) =>
          (
            await db.query("select public.set_workspace_contact_archive($1,$2,$3,$4) result", [
              org,
              id,
              revision,
              archive,
            ])
          ).rows[0].result;
        const state = await read(own);
        expect(state).toMatchObject({ archived_at: null, can_change: true });
        expect(await read(peer)).toBeNull();
        expect(await read(foreign)).toBeNull();
        expect(await read(deleted)).toBeNull();
        await expectDbError(
          db,
          "select public.set_workspace_contact_archive($1,$2,$3,true)",
          [org, peer, state.revision],
          /permission|forbidden|access/i,
        );
        await expectDbError(
          db,
          "update public.contacts set archived_at=now() where id=$1",
          [own],
          /permission|forbidden|access/i,
        );
        expect(await change(own, state.revision, true)).toBe("saved");
        const archived = await read(own);
        expect(archived.archived_at).toBeTruthy();
        expect(archived.revision).not.toBe(state.revision);
        expect((await list()).rows.map((r: { id: string }) => r.id)).toContain(own);
        expect(await change(own, state.revision, false)).toBe("conflict");
        expect(
          (await db.query("update public.contacts set first_name='Should not match' where id=$1 returning id", [own]))
            .rowCount,
        ).toBe(0);
        await expectDbError(
          db,
          "select public.workspace_safe_field_update($1,'contact',$2,$3)",
          [org, own, { first_name: "Not changed" }],
          /permission|forbidden|access/i,
        );
        expect(
          (await db.query("select public.workspace_directory_projection($1,'contacts',$2) result", [org, own])).rows[0]
            .result.rows[0].id,
        ).toBe(own);
        expect(
          (
            await db.query("select public.workspace_directory_projection($1,'contacts',null,0,100) result", [org])
          ).rows[0].result.rows.map((r: { id: string }) => r.id),
        ).not.toContain(own);
        expect(
          (await db.query("select public.global_search($1,'Archive Synthetic One') result", [org])).rows[0].result
            .contacts,
        ).toEqual([]);
        expect(
          (await db.query("select contact_id from public.activities where id=$1", [activity])).rows[0].contact_id,
        ).toBe(own);
        expect(
          (
            await db.query(
              "update public.activities set subject='Historic task revised' where id=$1 returning contact_id",
              [activity],
            )
          ).rows[0].contact_id,
        ).toBe(own);
        await expectDbError(
          db,
          "insert into public.activities(organization_id,owner_id,type,subject,contact_id) values($1,$2,'task','New link',$3)",
          [org, manager, own],
          /active contact|permission/i,
        );
        expect(
          (
            await db.query("select public.workspace_email_recipient_check($1,$2,null,$3,null) result", [
              org,
              address,
              own,
            ])
          ).rows[0].result,
        ).toBeNull();
        await db.query("reset role");
        await db.query(
          "insert into public.contacts(id,organization_id,owner_id,first_name,email) values($1,$2,$3,'Synthetic Duplicate',$4)",
          [duplicate, org, manager, address],
        );
        await db.query("set local role authenticated");
        expect(await read(own)).toMatchObject({ blocked: "duplicate" });
        expect(await change(own, archived.revision, false)).toBe("blocked");
        await db.query("reset role");
        await db.query("update public.contacts set deleted_at=now() where id=$1", [duplicate]);
        await db.query("set local role authenticated");
        expect(await change(own, archived.revision, false)).toBe("saved");
        expect(await read(own)).toMatchObject({ archived_at: null });
        expect(
          (await db.query("select contact_id from public.activities where id=$1", [activity])).rows[0].contact_id,
        ).toBe(own);
        await db.query("reset role");
        expect(
          (
            await db.query(
              "select action from public.audit_logs where organization_id=$1 and entity_id=$2 and action in ('contact.archived','contact.unarchived') order by action",
              [org, own],
            )
          ).rows,
        ).toEqual([{ action: "contact.archived" }, { action: "contact.unarchived" }]);
      },
    );
  });

  it("preserves deal and quotation links, blocks archived conversion and queued delivery, and protects field restrictions", async () => {
    const org = await orgId("falcon-interiors"),
      owner = await userId("owner@falcon.dev"),
      manager = await userId("manager@falcon.dev");
    const contact = randomUUID(),
      optout = randomUUID(),
      deal = randomUUID(),
      quote = randomUUID(),
      lead = randomUUID();
    const email = "archive-delivery-" + randomUUID() + "@example.test",
      blockedEmail = "archive-optout-" + randomUUID() + "@example.test";
    let pipe: string, stage: string;
    await withSetup(
      async (db) => {
        await db.query(
          "insert into public.contacts(id,organization_id,owner_id,first_name,email,do_not_contact) values($1,$2,$3,'QA recipient',$4,false),($5,$2,$3,'QA opted out',$6,true)",
          [contact, org, owner, email, optout, blockedEmail],
        );
        const picked = (
          await db.query(
            "select p.id pipeline,s.id stage from public.pipelines p join public.pipeline_stages s on s.pipeline_id=p.id where p.organization_id=$1 and p.archived_at is null and s.kind='open' order by p.sort_order,s.sort_order limit 1",
            [org],
          )
        ).rows[0];
        pipe = picked.pipeline;
        stage = picked.stage;
        await db.query(
          "insert into public.deals(id,organization_id,pipeline_id,stage_id,owner_id,name,contact_id) values($1,$2,$3,$4,$5,'QA historic deal',$6)",
          [deal, org, pipe, stage, owner, contact],
        );
        await db.query(
          "insert into public.quotations(id,organization_id,quote_number,title,owner_id,contact_id) values($1,$2,$3,'QA historic quote',$4,$5)",
          [quote, org, "QA-" + quote, owner, contact],
        );
        const status = (
          await db.query("select id from public.lead_statuses where organization_id=$1 and is_default limit 1", [org])
        ).rows[0].id;
        await db.query(
          "insert into public.leads(id,organization_id,owner_id,first_name,status_id) values($1,$2,$3,'QA conversion',$4)",
          [lead, org, owner, status],
        );
        await db.query(
          "insert into public.role_permissions(organization_id,role_id,permission_key,scope) select organization_id,role_id,x,'all' from public.organization_memberships cross join unnest(array['contacts.read','contacts.update']) x where organization_id=$1 and user_id=$2 on conflict(role_id,permission_key) do update set scope='all'",
          [org, manager],
        );
      },
      { email: "owner@falcon.dev" },
      async (db) => {
        const read = async (id: string) =>
          (await db.query("select public.workspace_contact_archive_state($1,$2) result", [org, id])).rows[0].result;
        const change = async (id: string, archive: boolean) => {
          const revision = (await read(id)).revision;
          return (
            await db.query("select public.set_workspace_contact_archive($1,$2,$3,$4) result", [
              org,
              id,
              revision,
              archive,
            ])
          ).rows[0].result;
        };
        const emailCheck = async (address: string, id: string | null) =>
          (
            await db.query("select public.workspace_email_recipient_check($1,$2,null,$3,null) result", [
              org,
              address,
              id,
            ])
          ).rows[0].result;
        const current = async () =>
          (
            await db.query("select public.workspace_automation_recipient_current($1,'deal',$2,$3,$4) result", [
              org,
              deal,
              contact,
              email,
            ])
          ).rows[0].result;
        const claims = async (role: string, sub?: string) =>
          db.query("select set_config('request.jwt.claims',$1,true)", [JSON.stringify({ role, sub, aal: "aal2" })]);
        await expectDbError(
          db,
          "select public.workspace_automation_recipient_current($1,'deal',$2,$3,$4)",
          [org, deal, contact, email],
          /permission/i,
        );
        expect(await emailCheck(email, contact)).toMatchObject({ to: email });
        await db.query("reset role");
        await db.query("set local role service_role");
        await claims("service_role");
        expect(await current()).toBe(true);
        await db.query("reset role");
        await db.query("set local role authenticated");
        await claims("authenticated", owner);
        expect(await change(contact, true)).toBe("saved");
        expect(await change(optout, true)).toBe("saved");
        expect(await emailCheck(email, contact)).toBeNull();
        expect(await emailCheck(blockedEmail, null)).toBeNull();
        await db.query("reset role");
        await db.query("set local role service_role");
        await claims("service_role");
        expect(await current()).toBe(false);
        await db.query("reset role");
        await db.query("set local role authenticated");
        await claims("authenticated", owner);
        expect(
          (await db.query("update public.deals set name='QA preserved' where id=$1 returning contact_id", [deal]))
            .rows[0].contact_id,
        ).toBe(contact);
        expect(
          (await db.query("select contact_id from public.quotations where id=$1", [quote])).rows[0].contact_id,
        ).toBe(contact);
        await expectDbError(
          db,
          "insert into public.deals(organization_id,pipeline_id,stage_id,owner_id,name,contact_id) values($1,$2,$3,$4,'QA new forbidden',$5)",
          [org, pipe, stage, owner, contact],
          /active contact/i,
        );
        const conversion = { contact_mode: "existing", contact_id: contact, company_mode: "none", deal_mode: "none" };
        await expectDbError(db, "select public.convert_lead($1,$2)", [lead, conversion], /active contact/i);
        const revision = (await read(contact)).revision;
        await db.query("reset role");
        await db.query(
          "insert into public.field_permissions(organization_id,role_id,entity,field,access) select organization_id,role_id,'contact','archive','read' from public.organization_memberships where organization_id=$1 and user_id=$2 on conflict(role_id,entity,field) do update set access='read'",
          [org, manager],
        );
        await db.query("set local role authenticated");
        await claims("authenticated", manager);
        expect(await read(contact)).toMatchObject({ can_change: false });
        await expectDbError(
          db,
          "select public.set_workspace_contact_archive($1,$2,$3,false)",
          [org, contact, revision],
          /permission|forbidden|access/i,
        );
        await db.query("reset role");
        await db.query(
          "update public.field_permissions set access='hidden' where organization_id=$1 and entity='contact' and field='archive' and role_id=(select role_id from public.organization_memberships where organization_id=$1 and user_id=$2)",
          [org, manager],
        );
        await db.query("set local role authenticated");
        await claims("authenticated", manager);
        expect(await read(contact)).toBeNull();
        expect(
          (await db.query("select public.workspace_archived_contacts($1) result", [org])).rows[0].result,
        ).toBeNull();
        expect((await db.query("select archived_at from public.contacts where id=$1", [contact])).rows).toEqual([]);
        await claims("authenticated", owner);
        expect(await change(contact, false)).toBe("saved");
        expect(
          (await db.query("select public.convert_lead($1,$2) result", [lead, conversion])).rows[0].result.contact_id,
        ).toBe(contact);
      },
    );
  });
});
