import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { closePool, expectDbError, orgId, TEST_DATABASE_URL, userId, withSetup } from "./db-helpers";

const target = TEST_DATABASE_URL ? new URL(TEST_DATABASE_URL) : null;
afterAll(closePool);
describe.skipIf(
  !target ||
    target.hostname !== "127.0.0.1" ||
    target.port !== "55439" ||
    target.pathname !== "/ajix_cross_quote_archive_offboard_qa" ||
    Boolean(target.search),
)("quotation dispatch, reversible directory archive and offboarding together", () => {
  it("retains active consent at an archived company, denies archived recipients, and preserves receipt hold after offboarding", async () => {
    const org = await orgId("falcon-interiors"),
      departing = await userId("sara@falcon.dev");
    const receiving = await userId("owner@falcon.dev");
    const company = randomUUID(),
      contact = randomUUID(),
      archiveContact = randomUUID();
    const quoteActive = randomUUID(),
      versionActive = randomUUID();
    const quoteArchive = randomUUID(),
      versionArchive = randomUUID();
    const quoteChanged = randomUUID(),
      versionChanged = randomUUID(),
      newVersion = randomUUID();
    const addr = "qa-cross-active-" + randomUUID() + "@example.invalid";
    const archiveAddr = "qa-cross-archive-" + randomUUID() + "@example.invalid";
    const draft = "a".repeat(64),
      render = "b".repeat(64);
    let sourceMembership = "",
      destinationMembership = "";
    await withSetup(
      async (db) => {
        const member = async (actor: string) =>
          (
            await db.query(
              "select id,role_id from public.organization_memberships where organization_id=$1 and user_id=$2",
              [org, actor],
            )
          ).rows[0];
        const src = await member(departing);
        sourceMembership = src.id;
        destinationMembership = (await member(receiving)).id;
        for (const [key, scope] of [
          ["quotations.read", "all"],
          ["quotations.send", "own"],
          ["quotations.update", "own"],
          ["contacts.read", "own"],
          ["contacts.update", "own"],
          ["companies.read", "own"],
          ["companies.update", "own"],
          ["communication.read", "all"],
          ["communication.send", "all"],
        ])
          await db.query(
            "insert into public.role_permissions(organization_id,role_id,permission_key,scope) values($1,$2,$3,$4) on conflict(role_id,permission_key) do update set scope=excluded.scope",
            [org, src.role_id, key, scope],
          );
        await db.query("update public.web_forms set is_active=false where organization_id=$1 and default_owner_id=$2", [
          org,
          departing,
        ]);
        await db.query(
          "insert into public.companies(id,organization_id,owner_id,name) values($1,$2,$3,'QA cross lifecycle company')",
          [company, org, departing],
        );
        await db.query(
          "insert into public.contacts(id,organization_id,owner_id,first_name,email,company_id) values($1,$2,$3,'Active QA contact',$4,$5),($6,$2,$3,'Archived QA contact',$7,$5)",
          [contact, org, departing, addr, company, archiveContact, archiveAddr],
        );
        for (const [q, v, c, n] of [
          [quoteActive, versionActive, contact, "QA-CROSS-A"],
          [quoteArchive, versionArchive, archiveContact, "QA-CROSS-B"],
          [quoteChanged, versionChanged, contact, "QA-CROSS-C"],
        ]) {
          await db.query(
            "insert into public.quotations(id,organization_id,quote_number,title,owner_id,contact_id,company_id) values($1,$2,$3,'QA cross quote',$4,$5,$6)",
            [q, org, n, departing, c, company],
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
        await db.query(
          "insert into public.quotation_versions(id,organization_id,quotation_id,version_no,status,is_locked,valid_until) values($1,$2,$3,2,'approved',true,current_date+7)",
          [newVersion, org, quoteChanged],
        );
      },
      { email: "sara@falcon.dev" },
      async (db) => {
        const actor = async (uid = departing, aal = "aal1") => {
          await db.query("reset role");
          await db.query("set local role authenticated");
          await db.query("select set_config('request.jwt.claims',$1,true)", [
            JSON.stringify({ sub: uid, role: "authenticated", aal }),
          ]);
        };
        const service = async () => {
          await db.query("reset role");
          await db.query("set local role service_role");
        };
        const quoteProof = async (q: string, v: string, a: string) =>
          (await db.query("select public.workspace_quotation_email_preflight($1,$2,$3,$4,false) d", [org, q, v, a]))
            .rows[0].d;
        const contactProof = async (c: string, a: string) =>
          (await db.query("select public.workspace_email_recipient_check($1,$2,null,$3,null) d", [org, a, c])).rows[0]
            .d;
        const claim = async (q: string, v: string, a: string, hash: string | null = render) =>
          (
            await db.query("select public.workspace_quotation_email_attempt($1,$2,$3,$4,false,$5,$6,$7) d", [
              org,
              q,
              v,
              a,
              randomUUID(),
              draft,
              hash,
            ])
          ).rows[0].d;
        const receipt = async (attempt: string, a: string) =>
          (
            await db.query(
              "select public.workspace_quotation_email_receipt($1,$2,$3,$4,$5,'accepted_untracked','QA subject','QA synthetic','mock-receipt') d",
              [org, departing, attempt, render, a],
            )
          ).rows[0].d;
        const track = async (q: string, v: string, a: string, attempt: string) =>
          (
            await db.query("select public.workspace_quotation_email_track($1,$2,$3,$4,false,$5) d", [
              org,
              q,
              v,
              a,
              attempt,
            ])
          ).rows[0].d;
        expect(await quoteProof(quoteActive, versionActive, addr)).toMatchObject({ to: addr });
        expect(await contactProof(contact, addr)).toMatchObject({ to: addr });
        // Archive the company through the real workspace RPC. Existing relationships remain; active contact consent is independent.
        await actor(receiving, "aal2");
        const state = (await db.query("select public.workspace_company_archive_state($1,$2) d", [org, company])).rows[0]
          .d;
        expect(
          (
            await db.query("select public.set_workspace_company_archive($1,$2,$3,true) d", [
              org,
              company,
              state.revision,
            ])
          ).rows[0].d,
        ).toBe("saved");
        await actor();
        expect(await quoteProof(quoteActive, versionActive, addr)).toMatchObject({ to: addr });
        expect(await contactProof(contact, addr)).toMatchObject({ to: addr });
        const claimArchive = await claim(quoteArchive, versionArchive, archiveAddr);
        expect(claimArchive.state).toBe("claimed");
        await service();
        expect(await receipt(claimArchive.attemptId, archiveAddr)).toBe(true);
        await actor(receiving, "aal2");
        const contactState = (
          await db.query("select public.workspace_contact_archive_state($1,$2) d", [org, archiveContact])
        ).rows[0].d;
        expect(
          (
            await db.query("select public.set_workspace_contact_archive($1,$2,$3,true) d", [
              org,
              archiveContact,
              contactState.revision,
            ])
          ).rows[0].d,
        ).toBe("saved");
        await actor();
        expect(await contactProof(archiveContact, archiveAddr)).toBeNull();
        expect(await quoteProof(quoteArchive, versionArchive, archiveAddr)).toBeNull();
        expect(await track(quoteArchive, versionArchive, archiveAddr, claimArchive.attemptId)).toBe(false);
        // Actual accepted mocked receipt must not cause a stale revision or revoked sender to become sent.
        const changed = await claim(quoteChanged, versionChanged, addr);
        expect(changed.state).toBe("claimed");
        const active = await claim(quoteActive, versionActive, addr);
        expect(active.state).toBe("claimed");
        await service();
        expect(await receipt(changed.attemptId, addr)).toBe(true);
        expect(await receipt(active.attemptId, addr)).toBe(true);
        await db.query("reset role");
        await db.query("select private.allow_workflow('quotation')");
        await db.query("update public.quotations set current_version_id=$1 where id=$2", [newVersion, quoteChanged]);
        await db.query("select private.end_workflow('quotation')");
        await actor();
        expect(await track(quoteChanged, versionChanged, addr, changed.attemptId)).toBe(false);
        await actor(receiving, "aal2");
        const off = (
          await db.query("select public.complete_workspace_offboarding($1,$2,$3,true) d", [
            org,
            sourceMembership,
            destinationMembership,
          ])
        ).rows[0].d;
        expect(off.quotations).toBeGreaterThanOrEqual(3);
        await actor();
        expect(await quoteProof(quoteActive, versionActive, addr)).toBeNull();
        expect(await track(quoteActive, versionActive, addr, active.attemptId)).toBe(false);
        await actor(receiving, "aal2");
        expect(await quoteProof(quoteActive, versionActive, addr)).toMatchObject({ to: addr });
        expect(await claim(quoteActive, versionActive, addr, null)).toEqual({ state: "unknown" });
        expect(await track(quoteActive, versionActive, addr, active.attemptId)).toBe(false);
        await expectDbError(
          db,
          "select public.mark_quotation_sent($1,'manual')",
          [quoteActive],
          /unresolved email attempt/i,
        );
        await expectDbError(
          db,
          "select public.record_workspace_quotation_email_sent($1,$2,$3,$4,false)",
          [org, quoteActive, versionActive, addr],
          /permission/i,
        );
        await db.query("reset role");
        const snapshot = (
          await db.query("select owner_id,contact_id,company_id,customer_status from public.quotations where id=$1", [
            quoteActive,
          ])
        ).rows[0];
        expect(snapshot).toEqual({
          owner_id: receiving,
          contact_id: contact,
          company_id: company,
          customer_status: "not_sent",
        });
        expect(
          (
            await db.query("select archived_at is not null as archived,owner_id from public.contacts where id=$1", [
              archiveContact,
            ])
          ).rows[0],
        ).toEqual({ archived: true, owner_id: receiving });
        expect(
          (
            await db.query("select archived_at is not null as archived,owner_id from public.companies where id=$1", [
              company,
            ])
          ).rows[0],
        ).toEqual({ archived: true, owner_id: receiving });
        expect(
          (
            await db.query(
              "select count(*)::int n from public.quotation_responses where quotation_id=any($1::uuid[]) and event='sent'",
              [[quoteActive, quoteArchive, quoteChanged]],
            )
          ).rows[0].n,
        ).toBe(0);
        expect(
          (
            await db.query(
              "select count(*)::int n from public.email_logs where quotation_id=any($1::uuid[]) and provider_message_id='mock-receipt'",
              [[quoteActive, quoteArchive, quoteChanged]],
            )
          ).rows[0].n,
        ).toBe(3);
      },
    );
  });
});
