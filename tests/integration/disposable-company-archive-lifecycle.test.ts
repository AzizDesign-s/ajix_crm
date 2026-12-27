import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { closePool, expectDbError, orgId, TEST_DATABASE_URL, userId, withSetup } from "./db-helpers";

const target = TEST_DATABASE_URL ? new URL(TEST_DATABASE_URL) : null;
const enabled =
  process.env.AJIX_DISPOSABLE_COMPANY_ARCHIVE === "1" &&
  target?.hostname === "127.0.0.1" &&
  target.port === "55439" &&
  target.pathname === "/ajix_company_archive_20261223_qa" &&
  !target.search;
afterAll(closePool);

describe.skipIf(!enabled)("reversible company archive in synthetic workspace", () => {
  it("scopes archive/restore, excludes active discovery, protects fields and preserves audit", async () => {
    const org = await orgId("falcon-interiors"),
      foreignOrg = await orgId("oasis-realty");
    const actor = await userId("manager@falcon.dev"),
      peerOwner = await userId("owner@falcon.dev");
    const own = randomUUID(),
      peer = randomUUID(),
      foreign = randomUUID(),
      deleted = randomUUID(),
      duplicate = randomUUID();
    const companyName = "QA reversible company " + randomUUID(),
      email = randomUUID() + "@example.invalid";
    await withSetup(
      async (db) => {
        await db.query(
          "insert into public.companies(id,organization_id,owner_id,name,email,deleted_at) values($1,$2,$3,$9,$10,null),($4,$2,$5,'QA peer company',null,null),($6,$7,null,'QA foreign company',null,null),($8,$2,$3,'QA deleted company',null,now())",
          [own, org, actor, peer, peerOwner, foreign, foreignOrg, deleted, companyName, email],
        );
        await db.query(
          "insert into public.role_permissions(organization_id,role_id,permission_key,scope) select organization_id,role_id,p,'own' from public.organization_memberships cross join unnest(array['companies.read','companies.update','contacts.read','contacts.create','contacts.update']) p where organization_id=$1 and user_id=$2 on conflict(role_id,permission_key) do update set scope='own'",
          [org, actor],
        );
      },
      { email: "manager@falcon.dev" },
      async (db) => {
        const state = async (id: string) =>
          (await db.query("select public.workspace_company_archive_state($1,$2) result", [org, id])).rows[0].result;
        const change = async (id: string, revision: string, archive: boolean) =>
          (
            await db.query("select public.set_workspace_company_archive($1,$2,$3,$4) result", [
              org,
              id,
              revision,
              archive,
            ])
          ).rows[0].result;
        const before = await state(own);
        expect(before).toMatchObject({ archived_at: null, can_change: true });
        expect(await state(peer)).toBeNull();
        expect(await state(foreign)).toBeNull();
        expect(await state(deleted)).toBeNull();
        await expectDbError(
          db,
          "select public.set_workspace_company_archive($1,$2,$3,true)",
          [org, peer, before.revision],
          /permission|forbidden/i,
        );
        await expectDbError(
          db,
          "update public.companies set archived_at=now() where id=$1",
          [own],
          /permission|forbidden/i,
        );
        await expectDbError(
          db,
          "insert into public.contacts(organization_id,owner_id,first_name,company_id) values($1,$2,'QA inaccessible company',$3)",
          [org, actor, peer],
          /active company/i,
        );
        expect(await change(own, before.revision, true)).toBe("saved");
        const archived = await state(own);
        expect(archived.archived_at).toBeTruthy();
        expect(archived.revision).not.toBe(before.revision);
        expect(await change(own, before.revision, false)).toBe("conflict");
        expect(
          (await db.query("select public.workspace_archived_companies($1) result", [org])).rows[0].result.rows.map(
            (row: { id: string }) => row.id,
          ),
        ).toContain(own);
        expect(
          (await db.query("select public.workspace_directory_projection($1,'companies',$2) result", [org, own])).rows[0]
            .result.rows[0].id,
        ).toBe(own);
        expect(
          (
            await db.query("select public.workspace_directory_projection($1,'companies',null,0,100) result", [org])
          ).rows[0].result.rows.map((r: { id: string }) => r.id),
        ).not.toContain(own);
        expect(
          (await db.query("select public.global_search($1,$2) result", [org, companyName])).rows[0].result.companies,
        ).toEqual([]);
        expect(
          (await db.query("update public.companies set name='QA forbidden change' where id=$1 returning id", [own]))
            .rowCount,
        ).toBe(0);
        await expectDbError(
          db,
          "select public.workspace_safe_field_update($1,'company',$2,$3)",
          [org, own, { name: "forbidden" }],
          /permission|forbidden/i,
        );
        await db.query("reset role");
        await db.query("insert into public.companies(id,organization_id,owner_id,name) values($1,$2,$3,$4)", [
          duplicate,
          org,
          actor,
          companyName.toUpperCase(),
        ]);
        await db.query("set local role authenticated");
        expect(await state(own)).toMatchObject({ blocked: "duplicate" });
        expect(await change(own, archived.revision, false)).toBe("blocked");
        expect(
          (
            await db.query("select public.workspace_directory_duplicate_review($1,'company',$2) result", [
              org,
              duplicate,
            ])
          ).rows[0].result,
        ).toContainEqual(expect.objectContaining({ id: own, archived: true }));
        await db.query("reset role");
        await db.query("update public.companies set deleted_at=now() where id=$1", [duplicate]);
        await db.query(
          "insert into public.field_permissions(organization_id,role_id,entity,field,access) select organization_id,role_id,'company','archive','read' from public.organization_memberships where organization_id=$1 and user_id=$2 on conflict(role_id,entity,field) do update set access='read'",
          [org, actor],
        );
        await db.query("set local role authenticated");
        expect(await state(own)).toMatchObject({ can_change: false });
        await expectDbError(
          db,
          "select public.set_workspace_company_archive($1,$2,$3,false)",
          [org, own, archived.revision],
          /permission|forbidden/i,
        );
        await db.query("reset role");
        await db.query(
          "update public.field_permissions set access='hidden' where organization_id=$1 and entity='company' and field='archive' and role_id=(select role_id from public.organization_memberships where organization_id=$1 and user_id=$2)",
          [org, actor],
        );
        await db.query("set local role authenticated");
        expect(await state(own)).toBeNull();
        expect(
          (await db.query("select public.workspace_archived_companies($1) result", [org])).rows[0].result,
        ).toBeNull();
        expect((await db.query("select archived_at from public.companies where id=$1", [own])).rows).toEqual([]);
        await db.query("reset role");
        await db.query(
          "delete from public.field_permissions where organization_id=$1 and entity='company' and field='archive' and role_id=(select role_id from public.organization_memberships where organization_id=$1 and user_id=$2)",
          [org, actor],
        );
        await db.query("set local role authenticated");
        expect(await change(own, archived.revision, false)).toBe("saved");
        expect(await state(own)).toMatchObject({ archived_at: null });
        await db.query("reset role");
        expect(
          (
            await db.query(
              "select action from public.audit_logs where organization_id=$1 and entity_id=$2 and action in ('company.archived','company.unarchived') order by action",
              [org, own],
            )
          ).rows,
        ).toEqual([{ action: "company.archived" }, { action: "company.unarchived" }]);
      },
    );
  });
  it("preserves existing contact/deal/quote/history and recipient consent, and blocks every new company link", async () => {
    const org = await orgId("falcon-interiors"),
      owner = await userId("owner@falcon.dev");
    const company = randomUUID(),
      contact = randomUUID(),
      optout = randomUUID(),
      deal = randomUUID(),
      activity = randomUUID(),
      note = randomUUID(),
      attachment = randomUUID(),
      lead = randomUUID();
    const email = randomUUID() + "@example.invalid",
      optoutEmail = randomUUID() + "@example.invalid";
    let pipeline: string, stage: string, quote: string;
    await withSetup(
      async (db) => {
        await db.query(
          "insert into public.companies(id,organization_id,owner_id,name) values($1,$2,$3,'QA historical company')",
          [company, org, owner],
        );
        await db.query(
          "insert into public.contacts(id,organization_id,owner_id,first_name,email,company_id,do_not_contact) values($1,$2,$3,'QA Contact active',$4,$5,false),($6,$2,$3,'QA Contact opted out',$7,$5,true)",
          [contact, org, owner, email, company, optout, optoutEmail],
        );
        const picked = (
          await db.query(
            "select p.id pipeline,s.id stage from public.pipelines p join public.pipeline_stages s on s.pipeline_id=p.id where p.organization_id=$1 and p.archived_at is null and s.kind='open' order by p.sort_order,s.sort_order limit 1",
            [org],
          )
        ).rows[0];
        pipeline = picked.pipeline;
        stage = picked.stage;
        await db.query(
          "insert into public.deals(id,organization_id,pipeline_id,stage_id,owner_id,name,contact_id,company_id) values($1,$2,$3,$4,$5,'QA history',$6,$7)",
          [deal, org, pipeline, stage, owner, contact, company],
        );
        await db.query(
          "insert into public.activities(id,organization_id,owner_id,type,subject,company_id) values($1,$2,$3,'task','QA historical task',$4)",
          [activity, org, owner, company],
        );
        await db.query(
          "insert into public.notes(id,organization_id,owner_id,body,company_id) values($1,$2,$3,'QA company note',$4)",
          [note, org, owner, company],
        );
        await db.query(
          "insert into public.attachments(id,organization_id,owner_id,storage_path,file_name,mime_type,size_bytes,company_id) values($1,$2,$3,$4,'QA.txt','text/plain',1,$5)",
          [attachment, org, owner, org + "/" + attachment, company],
        );
        const status = (
          await db.query("select id from public.lead_statuses where organization_id=$1 and is_default limit 1", [org])
        ).rows[0].id;
        await db.query(
          "insert into public.leads(id,organization_id,owner_id,first_name,status_id) values($1,$2,$3,'QA conversion',$4)",
          [lead, org, owner, status],
        );
      },
      { email: "owner@falcon.dev" },
      async (db) => {
        const payload = {
          title: "QA linked quotation",
          company_id: company,
          contact_id: contact,
          deal_id: deal,
          currency: "AED",
          items: [{ name: "QA service", quantity: 1, unit_price: 10, tax_rate: 5, item_type: "custom" }],
        };
        quote = (await db.query("select public.create_quotation($1,$2) result", [org, payload])).rows[0].result;
        const emailCheck = async (to: string, id: string | null) =>
          (await db.query("select public.workspace_email_recipient_check($1,$2,null,$3,null) result", [org, to, id]))
            .rows[0].result;
        const readCompany = async () =>
          (await db.query("select public.workspace_company_archive_state($1,$2) result", [org, company])).rows[0]
            .result;
        const companyChange = async (archive: boolean) =>
          (
            await db.query("select public.set_workspace_company_archive($1,$2,$3,$4) result", [
              org,
              company,
              (await readCompany()).revision,
              archive,
            ])
          ).rows[0].result;
        const contactChange = async (archive: boolean) => {
          const state = (await db.query("select public.workspace_contact_archive_state($1,$2) result", [org, contact]))
            .rows[0].result;
          return (
            await db.query("select public.set_workspace_contact_archive($1,$2,$3,$4) result", [
              org,
              contact,
              state.revision,
              archive,
            ])
          ).rows[0].result;
        };
        const history = async () =>
          (await db.query("select public.workspace_company_commercial_history($1,$2) result", [org, company])).rows[0]
            .result;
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
        expect(await emailCheck(email, contact)).toMatchObject({ to: email });
        const historic = await history();
        expect(await companyChange(true)).toBe("saved");
        expect(await history()).toEqual(historic);
        expect(await emailCheck(email, contact)).toMatchObject({ to: email });
        expect(await emailCheck(optoutEmail, null)).toBeNull();
        await db.query("reset role");
        await db.query("set local role service_role");
        await claims("service_role");
        expect(await current()).toBe(true);
        await db.query("reset role");
        await db.query("set local role authenticated");
        await claims("authenticated", owner);
        expect(
          (
            await db.query(
              "update public.contacts set first_name='QA linked unchanged',company_id=$2 where id=$1 returning company_id",
              [contact, company],
            )
          ).rows[0].company_id,
        ).toBe(company);
        expect(
          (
            await db.query(
              "update public.deals set name='QA linked unchanged',company_id=$2 where id=$1 returning company_id",
              [deal, company],
            )
          ).rows[0].company_id,
        ).toBe(company);
        await db.query("select public.save_quotation_draft($1,$2)", [
          quote,
          { title: "QA retained existing company", company_id: company },
        ]);
        expect(
          (await db.query("select company_id from public.quotations where id=$1", [quote])).rows[0].company_id,
        ).toBe(company);
        const related = (
          await db.query("select public.workspace_related_records($1,'companies',$2) result", [org, company])
        ).rows[0].result;
        expect(related.contacts.map((r: { id: string }) => r.id)).toContain(contact);
        expect(related.deals.map((r: { id: string }) => r.id)).toContain(deal);
        expect(related.quotations.map((r: { id: string }) => r.id)).toContain(quote);
        expect(
          (await db.query("select company_id from public.activities where id=$1", [activity])).rows[0].company_id,
        ).toBe(company);
        await expectDbError(
          db,
          "insert into public.contacts(organization_id,owner_id,first_name,company_id) values($1,$2,'QA forbidden',$3)",
          [org, owner, company],
          /active company/i,
        );
        await expectDbError(
          db,
          "insert into public.deals(organization_id,pipeline_id,stage_id,owner_id,name,company_id) values($1,$2,$3,$4,'QA forbidden',$5)",
          [org, pipeline, stage, owner, company],
          /active company/i,
        );
        await expectDbError(db, "select public.create_quotation($1,$2)", [org, payload], /active company/i);
        await expectDbError(
          db,
          "insert into public.activities(organization_id,owner_id,type,subject,company_id) values($1,$2,'task','QA forbidden',$3)",
          [org, owner, company],
          /active company/i,
        );
        await db.query("reset role");
        expect((await db.query("select company_id from public.notes where id=$1", [note])).rows[0].company_id).toBe(
          company,
        );
        expect(
          (await db.query("select company_id from public.attachments where id=$1", [attachment])).rows[0].company_id,
        ).toBe(company);
        await expectDbError(
          db,
          "insert into public.notes(organization_id,owner_id,body,company_id) values($1,$2,'QA forbidden',$3)",
          [org, owner, company],
          /active company/i,
        );
        await expectDbError(
          db,
          "insert into public.attachments(organization_id,owner_id,storage_path,file_name,mime_type,size_bytes,company_id) values($1,$2,$3,'QA.txt','text/plain',1,$4)",
          [org, owner, org + "/" + randomUUID(), company],
          /active company/i,
        );
        await db.query("set local role authenticated");
        const conversion = {
          contact_mode: "existing",
          contact_id: contact,
          company_mode: "existing",
          company_id: company,
          create_deal: false,
        };
        await expectDbError(db, "select public.convert_lead($1,$2)", [lead, conversion], /active company/i);
        expect(await contactChange(true)).toBe("saved");
        expect(await contactChange(false)).toBe("saved");
        expect(await companyChange(false)).toBe("saved");
        expect(
          (await db.query("select public.convert_lead($1,$2) result", [lead, conversion])).rows[0].result.company_id,
        ).toBe(company);
      },
    );
  });
});
