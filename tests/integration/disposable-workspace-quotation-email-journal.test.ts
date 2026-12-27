import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { closePool, expectDbError, orgId, TEST_DATABASE_URL, userId, withSetup } from "./db-helpers";

const target = TEST_DATABASE_URL ? new URL(TEST_DATABASE_URL) : null;
afterAll(closePool);
describe.skipIf(
  !target ||
    target.hostname !== "127.0.0.1" ||
    target.port !== "55439" ||
    target.pathname !== "/ajix_quote_email_submission_qa" ||
    Boolean(target.search),
)("durable exact-version quotation dispatch (synthetic only)", () => {
  it("guards receipt authority, holds unknown sends and tracks accepted exact current version once", async () => {
    const org = await orgId("falcon-interiors"),
      foreign = await orgId("oasis-realty");
    const actor = await userId("sara@falcon.dev"),
      peer = await userId("owner@falcon.dev");
    const addr = "qa-quote-send@example.invalid";
    const contact = randomUUID();
    const q = randomUUID(),
      v = randomUUID(),
      qUnknown = randomUUID(),
      vUnknown = randomUUID();
    const qStale = randomUUID(),
      vStale = randomUUID(),
      vNew = randomUUID();
    const qManual = randomUUID(),
      vManual = randomUUID();
    const request = randomUUID(),
      draft = "d".repeat(64),
      render = "e".repeat(64);
    await withSetup(
      async (db) => {
        const role = (
          await db.query(
            "select role_id from public.organization_memberships where organization_id=$1 and user_id=$2",
            [org, actor],
          )
        ).rows[0].role_id;
        for (const [key, scope] of [
          ["quotations.read", "all"],
          ["quotations.send", "own"],
          ["quotations.update", "own"],
          ["contacts.read", "own"],
        ])
          await db.query(
            "insert into public.role_permissions(organization_id,role_id,permission_key,scope) values($1,$2,$3,$4) on conflict(role_id,permission_key) do update set scope=excluded.scope",
            [org, role, key, scope],
          );
        await db.query(
          "insert into public.contacts(id,organization_id,owner_id,first_name,email) values($1,$2,$3,'QA Customer',$4)",
          [contact, org, actor, addr],
        );
        for (const [quote, version, number] of [
          [q, v, "QA-QSEND-1"],
          [qUnknown, vUnknown, "QA-QSEND-2"],
          [qStale, vStale, "QA-QSEND-3"],
          [qManual, vManual, "QA-QSEND-4"],
        ]) {
          await db.query(
            "insert into public.quotations(id,organization_id,quote_number,title,owner_id,contact_id) values($1,$2,$3,'QA quote send',$4,$5)",
            [quote, org, number, actor, contact],
          );
          await db.query(
            "insert into public.quotation_versions(id,organization_id,quotation_id,version_no,status,is_locked,valid_until) values($1,$2,$3,1,'approved',true,current_date+7)",
            [version, org, quote],
          );
          await db.query("select private.allow_workflow('quotation')");
          await db.query("update public.quotations set internal_status='approved',current_version_id=$1 where id=$2", [
            version,
            quote,
          ]);
          await db.query("select private.end_workflow('quotation')");
        }
        await db.query(
          "insert into public.quotation_versions(id,organization_id,quotation_id,version_no,status,is_locked,valid_until) values($1,$2,$3,2,'approved',true,current_date+7)",
          [vNew, org, qStale],
        );
      },
      { email: "sara@falcon.dev" },
      async (db) => {
        const actorRole = async (uid = actor) => {
          await db.query("reset role");
          await db.query("set local role authenticated");
          await db.query("select set_config('request.jwt.claims',$1,true)", [
            JSON.stringify({ sub: uid, role: "authenticated", aal: "aal1" }),
          ]);
        };
        const service = async () => {
          await db.query("reset role");
          await db.query("set local role service_role");
        };
        const claim = async (
          quote: string,
          version: string,
          requestId: string,
          hash: string | null,
          d = draft,
          tenant = org,
        ) =>
          (
            await db.query("select public.workspace_quotation_email_attempt($1,$2,$3,$4,false,$5,$6,$7) d", [
              tenant,
              quote,
              version,
              addr,
              requestId,
              d,
              hash,
            ])
          ).rows[0].d;
        const receipt = async (attempt: string, state: string, provider: string | null, who = actor, address = addr) =>
          (
            await db.query(
              "select public.workspace_quotation_email_receipt($1,$2,$3,$4,$5,$6,'QA subject','Preview',$7) d",
              [org, who, attempt, render, address, state, provider],
            )
          ).rows[0].d;
        const track = async (quote: string, version: string, attempt: string) =>
          (
            await db.query("select public.workspace_quotation_email_track($1,$2,$3,$4,false,$5) d", [
              org,
              quote,
              version,
              addr,
              attempt,
            ])
          ).rows[0].d;
        const oldMark = "select public.record_workspace_quotation_email_sent($1,$2,$3,$4,false)";
        expect(await claim(q, v, request, null)).toEqual({ state: "ready" });
        expect(await claim(q, v, request, null, draft, foreign)).toEqual({ state: "unavailable" });
        const first = await claim(q, v, request, render);
        expect(first.state).toBe("claimed");
        expect(await claim(q, v, request, null)).toEqual({ state: "unknown" });
        expect(await claim(q, v, randomUUID(), render, "a".repeat(64))).toEqual({ state: "unknown" });
        expect(await claim(q, v, request, "b".repeat(64))).toEqual({ state: "conflict" });
        expect(await track(q, v, first.attemptId)).toBe(false);
        await expectDbError(db, oldMark, [org, q, v, addr], /permission/i);
        await expectDbError(db, "select public.mark_quotation_sent($1,'email')", [q], /recorded provider receipt/i);
        await expectDbError(db, "select * from private.workspace_quotation_email_attempts", [], /permission denied/i);
        await expectDbError(
          db,
          "select public.workspace_quotation_email_receipt($1,$2,$3,$4,$5,'accepted_untracked','QA','Preview','forged')",
          [org, actor, first.attemptId, render, addr],
          /permission denied/i,
        );
        await actorRole(peer);
        expect(await claim(q, v, randomUUID(), render)).toEqual({ state: "unknown" });
        await service();
        expect(await receipt(first.attemptId, "accepted_untracked", "fake-provider", peer)).toBe(false);
        expect(
          await receipt(first.attemptId, "accepted_untracked", "fake-provider", actor, "wrong@example.invalid"),
        ).toBe(false);
        expect(await receipt(first.attemptId, "accepted_untracked", "fake-provider")).toBe(true);
        expect(await receipt(first.attemptId, "accepted_untracked", "fake-provider")).toBe(true);
        await db.query("reset role");
        expect(
          (await db.query("select customer_status from public.quotations where id=$1", [q])).rows[0].customer_status,
        ).toBe("not_sent");
        expect(
          (await db.query("select status,provider_message_id from public.email_logs where quotation_id=$1", [q])).rows,
        ).toEqual([{ status: "sent", provider_message_id: "fake-provider" }]);
        await actorRole();
        expect(await claim(q, v, request, null)).toEqual({ state: "accepted_untracked", attemptId: first.attemptId });
        expect(await claim(q, v, randomUUID(), null)).toEqual({
          state: "accepted_untracked",
          attemptId: first.attemptId,
        });
        expect(await track(q, v, first.attemptId)).toBe(true);
        expect(await track(q, v, first.attemptId)).toBe(true);
        expect(await claim(q, v, request, null)).toEqual({ state: "tracked" });
        expect(await claim(q, v, randomUUID(), null)).toEqual({ state: "tracked" });
        await db.query("reset role");
        expect(
          (await db.query("select customer_status from public.quotations where id=$1", [q])).rows[0].customer_status,
        ).toBe("sent");
        expect(
          (
            await db.query(
              "select channel,version_id,recorded_by from public.quotation_responses where quotation_id=$1 and event='sent'",
              [q],
            )
          ).rows,
        ).toEqual([{ channel: "email", version_id: v, recorded_by: actor }]);
        await actorRole();
        const unknown = await claim(qUnknown, vUnknown, randomUUID(), render);
        expect(unknown.state).toBe("claimed");
        await service();
        expect(await receipt(unknown.attemptId, "unknown", null)).toBe(true);
        expect(await receipt(unknown.attemptId, "accepted_untracked", "late")).toBe(false);
        await actorRole();
        expect(await claim(qUnknown, vUnknown, randomUUID(), null, "f".repeat(64))).toEqual({ state: "unknown" });
        expect(await track(qUnknown, vUnknown, unknown.attemptId)).toBe(false);
        await expectDbError(
          db,
          "select public.mark_quotation_sent($1,'manual')",
          [qUnknown],
          /unresolved email attempt/i,
        );
        const stale = await claim(qStale, vStale, randomUUID(), render);
        expect(stale.state).toBe("claimed");
        await service();
        expect(await receipt(stale.attemptId, "accepted_untracked", "fake-stale")).toBe(true);
        await db.query("reset role");
        await db.query("select private.allow_workflow('quotation')");
        await db.query("update public.quotations set current_version_id=$1 where id=$2", [vNew, qStale]);
        await db.query("select private.end_workflow('quotation')");
        await actorRole();
        expect(await track(qStale, vStale, stale.attemptId)).toBe(false);
        expect(await claim(qStale, vStale, randomUUID(), null)).toEqual({ state: "unavailable" });
        await db.query("select public.mark_quotation_sent($1,'manual')", [qManual]);
        await db.query("select public.mark_quotation_sent($1,'manual')", [qManual]);
        await db.query("reset role");
        expect(
          (await db.query("select customer_status from public.quotations where id=$1", [qStale])).rows[0]
            .customer_status,
        ).toBe("not_sent");
        expect(
          (
            await db.query(
              "select count(*)::int n from public.quotation_responses where quotation_id=$1 and event='sent'",
              [qManual],
            )
          ).rows[0].n,
        ).toBe(1);
      },
    );
  });
});
