import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { closePool, orgId, TEST_DATABASE_URL, userId, withSetup, expectDbError } from "./db-helpers";

const target = TEST_DATABASE_URL ? new URL(TEST_DATABASE_URL) : null;
afterAll(closePool);
describe.skipIf(
  !target ||
    target.hostname !== "127.0.0.1" ||
    target.port !== "55439" ||
    target.pathname !== "/ajix_email_submission_qa" ||
    Boolean(target.search),
)("durable direct CRM email submission (synthetic only)", () => {
  it("blocks duplicate pending requests, isolates actors, finalizes once through service role and never auto-retries unknown outcomes", async () => {
    const org = await orgId("falcon-interiors");
    const foreign = await orgId("oasis-realty");
    const actor = await userId("sara@falcon.dev");
    const another = await userId("owner@falcon.dev");
    const address = "qa-direct-recipient@example.invalid";
    const request = randomUUID();
    const renderHash = "d".repeat(64);
    const draftHash = "e".repeat(64);
    const unknownHash = "a".repeat(64);
    const otherHash = "b".repeat(64);
    await withSetup(
      async (db) => {
        const role = (
          await db.query(
            "select role_id from public.organization_memberships where organization_id=$1 and user_id=$2",
            [org, actor],
          )
        ).rows[0].role_id;
        for (const key of ["communication.read", "communication.send", "contacts.read"])
          await db.query(
            "insert into public.role_permissions(organization_id,role_id,permission_key,scope) values($1,$2,$3,'all') on conflict(role_id,permission_key) do update set scope='all'",
            [org, role, key],
          );
      },
      { email: "sara@falcon.dev" },
      async (db) => {
        const claim = async (id: string, hash = draftHash, rendered = renderHash, tenant = org) =>
          (
            await db.query("select public.workspace_email_attempt_claim($1,$2,$3,$4,$5,null,null,null) d", [
              tenant,
              id,
              hash,
              rendered,
              address,
            ])
          ).rows[0].d;
        const finish = async (attempt: string, state: string, provider: string | null, principal = actor) =>
          (
            await db.query("select public.workspace_email_attempt_finish($1,$2,$3,$4,$5,$6,$7,$8) d", [
              org,
              principal,
              attempt,
              renderHash,
              state,
              "QA message",
              "Preview",
              provider,
            ])
          ).rows[0].d;
        const switchActor = async (id = actor) => {
          await db.query("reset role");
          await db.query("set local role authenticated");
          await db.query("select set_config('request.jwt.claims',$1,true)", [
            JSON.stringify({ sub: id, role: "authenticated", aal: "aal1" }),
          ]);
        };
        const switchService = async () => {
          await db.query("reset role");
          await db.query("set local role service_role");
        };
        const first = await claim(request);
        expect(first).toMatchObject({ state: "claimed" });
        expect(await claim(request)).toEqual({ state: "unknown" });
        expect(await claim(randomUUID())).toEqual({ state: "unknown" });
        expect(await claim(request, draftHash, "c".repeat(64))).toEqual({ state: "conflict" });
        expect(await claim(randomUUID(), draftHash, renderHash, foreign)).toEqual({ state: "unavailable" });
        await expectDbError(
          db,
          "select public.workspace_email_attempt_finish($1,$2,$3,$4,'accepted','QA','Preview','forged')",
          [org, actor, first.attemptId, renderHash],
          /permission denied/i,
        );
        await expectDbError(db, "select * from private.workspace_email_attempts", [], /permission denied/i);
        await switchService();
        expect(await finish(first.attemptId, "accepted", "fake-provider", another)).toBe(false);
        expect(await finish(first.attemptId, "accepted", "fake-provider")).toBe(true);
        expect(await finish(first.attemptId, "accepted", "fake-provider")).toBe(true);
        await db.query("reset role");
        const logs = await db.query(
          "select status,provider_message_id from public.email_logs where organization_id=$1 and sent_by=$2 and to_email=$3",
          [org, actor, address],
        );
        expect(logs.rows).toEqual([{ status: "sent", provider_message_id: "fake-provider" }]);
        await switchActor();
        expect(await claim(request)).toEqual({ state: "accepted" });
        expect(await claim(randomUUID())).toEqual({ state: "accepted" });
        expect(await claim(randomUUID(), draftHash, "c".repeat(64))).toEqual({ state: "conflict" });
        const unknown = await claim(randomUUID(), unknownHash);
        expect(unknown.state).toBe("claimed");
        await switchService();
        expect(await finish(unknown.attemptId, "unknown", null)).toBe(true);
        expect(await finish(unknown.attemptId, "accepted", "fake-late-provider")).toBe(false);
        await switchActor();
        expect(await claim(randomUUID(), unknownHash)).toEqual({ state: "unknown" });
        const cancelled = await claim(randomUUID(), otherHash);
        expect(cancelled.state).toBe("claimed");
        await switchService();
        expect(await finish(cancelled.attemptId, "cancelled", null)).toBe(true);
        await switchActor();
        // Cancellation was before dispatch, so a deliberately new submission may proceed.
        expect((await claim(randomUUID(), otherHash)).state).toBe("claimed");
      },
    );
  });
});
