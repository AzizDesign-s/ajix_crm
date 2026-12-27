import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { closePool, expectDbError, orgId, TEST_DATABASE_URL, userId, withSetup } from "./db-helpers";
const target = TEST_DATABASE_URL ? new URL(TEST_DATABASE_URL) : null;
afterAll(closePool);
describe.skipIf(
  !target ||
    target.hostname !== "127.0.0.1" ||
    target.port !== "55439" ||
    target.pathname !== "/ajix_submission_status_qa" ||
    Boolean(target.search),
)("private own submission status", () => {
  it("shows strict own metadata under current proof, manual address hash and accepted receipt only", async () => {
    const org = await orgId("falcon-interiors"),
      foreign = await orgId("oasis-realty");
    const actor = await userId("sara@falcon.dev"),
      peer = await userId("owner@falcon.dev");
    const contact = randomUUID(),
      linkedQuote = randomUUID(),
      linkedVersion = randomUUID(),
      manualQuote = randomUUID(),
      manualVersion = randomUUID();
    const addr = "qa-status-" + randomUUID() + "@example.invalid",
      manualAddr = "qa-manual-status-" + randomUUID() + "@example.invalid";
    const draft = "a".repeat(64),
      render = "b".repeat(64);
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
          ["contacts.update", "own"],
          ["quotations.read", "all"],
          ["quotations.send", "own"],
        ])
          await db.query(
            "insert into public.role_permissions(organization_id,role_id,permission_key,scope) values($1,$2,$3,$4) on conflict(role_id,permission_key) do update set scope=excluded.scope",
            [org, role, key, scope],
          );
        await db.query(
          "insert into public.contacts(id,organization_id,owner_id,first_name,email) values($1,$2,$3,'QA status customer',$4)",
          [contact, org, actor, addr],
        );
        for (const [q, v, c, n] of [
          [linkedQuote, linkedVersion, contact, "QA-STATUS-LINKED"],
          [manualQuote, manualVersion, null, "QA-STATUS-MANUAL"],
        ]) {
          await db.query(
            "insert into public.quotations(id,organization_id,quote_number,title,owner_id,contact_id) values($1,$2,$3,'QA status quotation',$4,$5)",
            [q, org, n, actor, c],
          );
          await db.query(
            "insert into public.quotation_versions(id,organization_id,quotation_id,version_no,status,is_locked,valid_until) values($1,$2,$3,1,'approved',true,current_date+7)",
            [v, org, q],
          );
          await db.query("select private.allow_workflow('quotation')");
          await db.query("update public.quotations set internal_status='approved',current_version_id=$1 where id=$2", [
            v,
            q,
          ]);
          await db.query("select private.end_workflow('quotation')");
        }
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
        const direct = async (tenant = org) =>
          (await db.query("select public.workspace_email_submission_status($1) d", [tenant])).rows[0].d;
        const quote = async (id: string, v: string, a: string, manual = false, tenant = org) =>
          (
            await db.query("select public.workspace_quotation_submission_status($1,$2,$3,$4,$5) d", [
              tenant,
              id,
              v,
              a,
              manual,
            ])
          ).rows[0].d;
        const d1 = (
          await db.query("select public.workspace_email_attempt_claim($1,$2,$3,$4,$5,null,$6,null) d", [
            org,
            randomUUID(),
            draft,
            render,
            addr,
            contact,
          ])
        ).rows[0].d;
        expect(d1.state).toBe("claimed");
        const qm = (
          await db.query("select public.workspace_quotation_email_attempt($1,$2,$3,$4,true,$5,$6,$7) d", [
            org,
            manualQuote,
            manualVersion,
            manualAddr,
            randomUUID(),
            draft,
            render,
          ])
        ).rows[0].d;
        expect(qm.state).toBe("claimed");
        const ql = (
          await db.query("select public.workspace_quotation_email_attempt($1,$2,$3,$4,false,$5,$6,$7) d", [
            org,
            linkedQuote,
            linkedVersion,
            addr,
            randomUUID(),
            draft,
            render,
          ])
        ).rows[0].d;
        expect(ql.state).toBe("claimed");
        const keys = ["attemptId", "createdAt", "kind", "resolvedAt", "state"];
        const rows = await direct();
        expect(rows).toHaveLength(1);
        expect(rows[0]).toMatchObject({ attemptId: d1.attemptId, state: "unknown", kind: "contact", resolvedAt: null });
        expect(Object.keys(rows[0]).sort()).toEqual(keys);
        expect(await direct(foreign)).toBeNull();
        expect((await quote(linkedQuote, linkedVersion, addr))[0]).toMatchObject({
          attemptId: ql.attemptId,
          state: "unknown",
          kind: "contact",
        });
        expect(await quote(linkedQuote, linkedVersion, "wrong@example.invalid")).toBeNull();
        expect(await quote(manualQuote, manualVersion, "wrong@example.invalid", true)).toEqual([]);
        expect(await quote(manualQuote, manualVersion, manualAddr, true)).toHaveLength(1);
        expect(await quote(linkedQuote, randomUUID(), addr)).toBeNull();
        expect(await quote(linkedQuote, linkedVersion, addr, false, foreign)).toBeNull();
        await user(peer, "aal2");
        expect(await direct()).toEqual([]);
        expect(await quote(linkedQuote, linkedVersion, addr)).toEqual([]);
        expect(await quote(manualQuote, manualVersion, manualAddr, true)).toEqual([]);
        await db.query("reset role");
        await db.query("set local role service_role");
        await expectDbError(db, "select public.workspace_email_submission_status($1)", [org], /permission denied/i);
        await expectDbError(
          db,
          "select public.workspace_quotation_submission_status($1,$2,$3,$4,false)",
          [org, linkedQuote, linkedVersion, addr],
          /permission denied/i,
        );
        expect(
          (
            await db.query(
              "select public.workspace_quotation_email_receipt($1,$2,$3,$4,$5,'accepted_untracked','QA','QA','mock-status') d",
              [org, actor, qm.attemptId, render, manualAddr],
            )
          ).rows[0].d,
        ).toBe(true);
        await user();
        const accepted = (await quote(manualQuote, manualVersion, manualAddr, true))[0];
        expect(accepted).toMatchObject({ attemptId: qm.attemptId, state: "accepted_untracked", kind: "manual" });
        expect(Object.keys(accepted).sort()).toEqual(keys);
        expect(accepted.resolvedAt).toBeTruthy();
        expect(
          (
            await db.query("select public.workspace_quotation_email_track($1,$2,$3,$4,true,$5) d", [
              org,
              manualQuote,
              manualVersion,
              manualAddr,
              qm.attemptId,
            ])
          ).rows[0].d,
        ).toBe(true);
        expect(
          (
            await db.query("select public.workspace_quotation_email_track($1,$2,$3,$4,true,$5) d", [
              org,
              manualQuote,
              manualVersion,
              manualAddr,
              qm.attemptId,
            ])
          ).rows[0].d,
        ).toBe(true);
        expect((await quote(manualQuote, manualVersion, manualAddr, true))[0].state).toBe("tracked");
        expect(
          (
            await db.query("select public.workspace_quotation_email_track($1,$2,$3,$4,false,$5) d", [
              org,
              linkedQuote,
              linkedVersion,
              addr,
              ql.attemptId,
            ])
          ).rows[0].d,
        ).toBe(false);
        await db.query("reset role");
        expect(
          (
            await db.query(
              "select count(*)::int n from public.quotation_responses where quotation_id=$1 and event='sent'",
              [manualQuote],
            )
          ).rows[0].n,
        ).toBe(1);
        await db.query(
          "insert into public.field_permissions(organization_id,role_id,entity,field,access) values($1,$2,'contact','email','hidden') on conflict(role_id,entity,field) do update set access='hidden'",
          [org, role],
        );
        await user();
        expect(await direct()).toEqual([]);
        expect(await quote(linkedQuote, linkedVersion, addr)).toBeNull();
        await db.query("reset role");
        await db.query(
          "delete from public.field_permissions where organization_id=$1 and role_id=$2 and entity='contact' and field='email'",
          [org, role],
        );
        await user(peer, "aal2");
        const state = (await db.query("select public.workspace_contact_archive_state($1,$2) d", [org, contact])).rows[0]
          .d;
        expect(
          (
            await db.query("select public.set_workspace_contact_archive($1,$2,$3,true) d", [
              org,
              contact,
              state.revision,
            ])
          ).rows[0].d,
        ).toBe("saved");
        await user();
        expect(await direct()).toEqual([]);
        expect(await quote(linkedQuote, linkedVersion, addr)).toBeNull();
        await db.query("reset role");
        await db.query(
          "delete from public.role_permissions where role_id=$1 and permission_key in ('communication.send','quotations.send')",
          [role],
        );
        await user();
        expect(await direct()).toBeNull();
        expect(await quote(manualQuote, manualVersion, manualAddr, true)).toBeNull();
        await db.query("reset role");
        await db.query("set local role anon");
        await expectDbError(db, "select public.workspace_email_submission_status($1)", [org], /permission denied/i);
        await expectDbError(
          db,
          "select public.workspace_quotation_submission_status($1,$2,$3,$4,false)",
          [org, linkedQuote, linkedVersion, addr],
          /permission denied/i,
        );
      },
    );
  });
});
