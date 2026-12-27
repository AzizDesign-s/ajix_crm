import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { closePool, expectDbError, orgId, TEST_DATABASE_URL, userId, withSetup } from "./db-helpers";

const target = TEST_DATABASE_URL ? new URL(TEST_DATABASE_URL) : null;
afterAll(closePool);
describe.skipIf(
  !target ||
    target.hostname !== "127.0.0.1" ||
    target.port !== "55439" ||
    target.pathname !== "/ajix_record_notes_qa" ||
    Boolean(target.search),
)("current record notes", () => {
  it("adds, edits, pins and soft-removes only own notes on an authorized active parent; preserves chronology and masks", async () => {
    const org = await orgId("falcon-interiors"),
      foreign = await orgId("oasis-realty");
    const actor = await userId("sara@falcon.dev"),
      peer = await userId("owner@falcon.dev");
    const lead = randomUUID(),
      peerLead = randomUUID(),
      contact = randomUUID(),
      company = randomUUID(),
      quote = randomUUID();
    const old = randomUUID(),
      newId = randomUUID(),
      peerNote = randomUUID(),
      readOnlyNote = randomUUID(),
      contactNote = randomUUID(),
      companyNote = randomUUID(),
      quoteNote = randomUUID();
    const secret = "QA private note content " + randomUUID();
    let role = "",
      support = "";
    await withSetup(
      async (db) => {
        role = (
          await db.query(
            "select role_id from public.organization_memberships where organization_id=$1 and user_id=$2",
            [org, actor],
          )
        ).rows[0].role_id;
        for (const [key, scope] of [
          ["leads.read", "all"],
          ["leads.update", "own"],
          ["contacts.read", "own"],
          ["contacts.update", "own"],
          ["companies.read", "own"],
          ["companies.update", "own"],
          ["quotations.read", "all"],
          ["quotations.update", "own"],
        ])
          await db.query(
            "insert into public.role_permissions(organization_id,role_id,permission_key,scope) values($1,$2,$3,$4) on conflict(role_id,permission_key) do update set scope=excluded.scope",
            [org, role, key, scope],
          );
        const status = (
          await db.query("select id from public.lead_statuses where organization_id=$1 and category='open' limit 1", [
            org,
          ])
        ).rows[0].id;
        await db.query(
          "insert into public.leads(id,organization_id,owner_id,status_id,first_name) values($1,$2,$3,$4,'QA note lead'),($5,$2,$6,$4,'QA peer lead')",
          [lead, org, actor, status, peerLead, peer],
        );
        await db.query(
          "insert into public.contacts(id,organization_id,owner_id,first_name) values($1,$2,$3,'QA note contact')",
          [contact, org, actor],
        );
        await db.query(
          "insert into public.companies(id,organization_id,owner_id,name) values($1,$2,$3,'QA note company')",
          [company, org, actor],
        );
        await db.query(
          "insert into public.quotations(id,organization_id,owner_id,quote_number,title) values($1,$2,$3,'QA-NOTES-QUOTE','QA note quotation')",
          [quote, org, actor],
        );
        await db.query(
          "insert into public.notes(id,organization_id,owner_id,body,lead_id,created_at,updated_at) values($1,$2,$3,'Older own note',$4,now()-interval '1 day',now()-interval '1 day'),($5,$2,$6,'Peer note',$4,now()-interval '2 days',now()-interval '2 days'),($7,$2,$3,'Own note on read-only parent',$8,now(),now())",
          [old, org, actor, lead, peerNote, peer, readOnlyNote, peerLead],
        );
        await db.query(
          "insert into public.notes(id,organization_id,owner_id,body,contact_id) values($1,$2,$3,'Historical contact note',$4)",
          [contactNote, org, actor, contact],
        );
        await db.query(
          "insert into public.notes(id,organization_id,owner_id,body,company_id) values($1,$2,$3,'Historical company note',$4)",
          [companyNote, org, actor, company],
        );
        await db.query(
          "insert into public.notes(id,organization_id,owner_id,body,quotation_id) values($1,$2,$3,'Historical quote note',$4)",
          [quoteNote, org, actor, quote],
        );
        await db.query(
          "insert into public.field_permissions(organization_id,role_id,entity,field,access) values($1,$2,'lead','email','hidden') on conflict(role_id,entity,field) do update set access='hidden'",
          [org, role],
        );
        support = (
          await db.query("insert into auth.users(email) values($1) returning id", [
            "qa-notes-support-" + randomUUID() + "@example.invalid",
          ])
        ).rows[0].id;
        await db.query(
          "insert into public.platform_users(user_id,role_id,mfa_required) select $1,id,false from public.platform_roles where key='support_engineer'",
          [support],
        );
      },
      { email: "sara@falcon.dev" },
      async (db) => {
        const user = async (id = actor, aal = "aal1") => {
          await db.query("reset role");
          await db.query("set local role authenticated");
          await db.query("select set_config('request.jwt.claims',$1,true)", [
            JSON.stringify({ sub: id, role: "authenticated", aal }),
          ]);
        };
        const sql = "select public.workspace_record_notes($1,$2,$3,$4,$5,$6,$7,$8) d";
        const op = async (
          entity: string,
          parent: string,
          operation: string,
          id: string | null = null,
          body: string | null = null,
          expected: string | null = null,
          pinned: boolean | null = null,
          tenant = org,
        ) => (await db.query(sql, [tenant, entity, parent, operation, id, body, expected, pinned])).rows[0].d;
        const row = (
          data: {
            rows: Array<{
              id: string;
              updatedAt: string;
              createdAt: string;
              body: string;
              pinned: boolean;
              mine: boolean;
            }>;
          },
          id: string,
        ) => data.rows.find((n) => n.id === id)!;
        const list = await op("lead", lead, "list");
        expect(list.editable).toBe(true);
        expect(row(list, old)).toMatchObject({ mine: true, body: "Older own note" });
        expect(row(list, peerNote)).toMatchObject({ mine: false, body: "Peer note" });
        expect((await op("lead", peerLead, "list")).editable).toBe(false);
        await expectDbError(db, sql, [foreign, "lead", lead, "list", null, null, null, null], /permission/i);
        await expectDbError(
          db,
          sql,
          [org, "lead", peerLead, "add", randomUUID(), "No write", null, null],
          /permission/i,
        );
        await expectDbError(
          db,
          sql,
          [org, "lead", lead, "edit", peerNote, "No peer edit", row(list, peerNote).updatedAt, null],
          /permission/i,
        );
        await expectDbError(
          db,
          "insert into public.notes(organization_id,lead_id,body,owner_id) values($1,$2,'Raw bypass',$3)",
          [org, lead, actor],
          /permission denied/i,
        );
        await expectDbError(db, "update public.notes set body='Raw bypass' where id=$1", [old], /permission denied/i);
        await expectDbError(db, "delete from public.notes where id=$1", [old], /permission denied/i);
        expect(await op("lead", lead, "add", newId, secret)).toEqual({ id: newId });
        expect(await op("lead", lead, "add", newId, secret)).toEqual({ id: newId });
        const added = row(await op("lead", lead, "list"), newId);
        expect(await op("lead", lead, "edit", newId, secret + " edited", added.updatedAt)).toEqual({ id: newId });
        const edited = row(await op("lead", lead, "list"), newId);
        expect(edited.createdAt).toBe(added.createdAt);
        expect(edited.updatedAt).not.toBe(added.updatedAt);
        await expectDbError(
          db,
          sql,
          [org, "lead", lead, "edit", newId, "Stale", added.updatedAt, null],
          /Note changed/i,
        );
        expect(await op("lead", lead, "pin", old, null, row(list, old).updatedAt, true)).toEqual({ id: old });
        const pinned = await op("lead", lead, "list");
        expect(pinned.rows[0].id).toBe(old);
        expect(pinned.rows[0].pinned).toBe(true);
        const timeline = (await db.query("select public.record_timeline('leads',$1) d", [lead])).rows[0].d as Array<{
          kind: string;
          id: string;
        }>;
        expect(timeline.filter((n) => n.kind === "note")[0]?.id).toBe(newId);
        expect(await op("lead", lead, "remove", newId, null, edited.updatedAt)).toEqual({ id: newId });
        expect((await op("lead", lead, "list")).rows.map((n: { id: string }) => n.id)).not.toContain(newId);
        expect((await db.query("select body from public.notes where id=$1", [newId])).rows).toEqual([]);
        await db.query("reset role");
        expect(
          (
            await db.query(
              "select deleted_at is not null as removed,body,owner_id,lead_id from public.notes where id=$1",
              [newId],
            )
          ).rows[0],
        ).toEqual({ removed: true, body: secret + " edited", owner_id: actor, lead_id: lead });
        const audit = (
          await db.query(
            "select action,summary,changes from public.audit_logs where entity_type='notes' and entity_id=$1 order by created_at,id",
            [newId],
          )
        ).rows;
        expect(audit.map((a) => a.action).sort()).toEqual([
          "workspace.note.add",
          "workspace.note.edit",
          "workspace.note.remove",
        ]);
        expect(JSON.stringify(audit)).not.toContain(secret);
        // Historical note read is preserved on archived contact/company, but no new or own mutation.
        await user(peer, "aal2");
        for (const [entity, id] of [
          ["contact", contact],
          ["company", company],
        ]) {
          const state = (
            await db.query(
              entity === "contact"
                ? "select public.workspace_contact_archive_state($1,$2) d"
                : "select public.workspace_company_archive_state($1,$2) d",
              [org, id],
            )
          ).rows[0].d;
          expect(
            (
              await db.query(
                entity === "contact"
                  ? "select public.set_workspace_contact_archive($1,$2,$3,true) d"
                  : "select public.set_workspace_company_archive($1,$2,$3,true) d",
                [org, id, state.revision],
              )
            ).rows[0].d,
          ).toBe("saved");
        }
        await user();
        const archivedContact = await op("contact", contact, "list"),
          archivedCompany = await op("company", company, "list");
        expect(archivedContact.editable).toBe(false);
        expect(archivedCompany.editable).toBe(false);
        expect(row(archivedContact, contactNote).body).toBe("Historical contact note");
        expect(row(archivedCompany, companyNote).body).toBe("Historical company note");
        await expectDbError(
          db,
          sql,
          [org, "contact", contact, "remove", contactNote, null, row(archivedContact, contactNote).updatedAt, null],
          /permission/i,
        );
        await expectDbError(
          db,
          sql,
          [org, "company", company, "add", randomUUID(), "No archive write", null, null],
          /permission/i,
        );
        await db.query("reset role");
        await db.query(
          "insert into public.field_permissions(organization_id,role_id,entity,field,access) values($1,$2,'quotation','internal_notes','read') on conflict(role_id,entity,field) do update set access='read'",
          [org, role],
        );
        await user();
        const readQuote = await op("quotation", quote, "list");
        expect(readQuote.editable).toBe(false);
        expect(row(readQuote, quoteNote).body).toBe("Historical quote note");
        await db.query("reset role");
        await db.query(
          "update public.field_permissions set access='hidden' where organization_id=$1 and role_id=$2 and entity='quotation' and field='internal_notes'",
          [org, role],
        );
        await user();
        await expectDbError(db, sql, [org, "quotation", quote, "list", null, null, null, null], /permission/i);
        expect((await db.query("select body from public.notes where id=$1", [quoteNote])).rows).toEqual([]);
        const qtimeline = (await db.query("select public.record_timeline('quotations',$1) d", [quote])).rows[0]
          .d as Array<{ id: string }>;
        expect(qtimeline.map((x) => x.id)).not.toContain(quoteNote);
        // Existing approved temporary support scope preserves historical read, never new management.
        await user(support, "aal2");
        const grant = (
          await db.query("select public.request_support_access($1,null,'QA note history',array['quotations'],2) d", [
            org,
          ])
        ).rows[0].d;
        await user(peer, "aal2");
        await db.query("select public.decide_support_access($1,true)", [grant]);
        await user(support, "aal2");
        // Original notes_select combines org membership read AND parent visibility, even with approved support.
        // Preserve the exact baseline (nonmember staff cannot newly see note body); do not broaden it.
        const priorPredicate = (
          await db.query(
            "select private.org_can_read($1) and private.parent_visible(null,null,null,null,$2) as allowed",
            [org, quote],
          )
        ).rows[0].allowed;
        expect(priorPredicate).toBe(false);
        expect((await db.query("select body from public.notes where id=$1", [quoteNote])).rows).toEqual([]);
        await expectDbError(db, sql, [org, "quotation", quote, "list", null, null, null, null], /permission/i);
      },
    );
  });
});
