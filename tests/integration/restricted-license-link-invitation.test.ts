import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { closePool, expectDbError, orgId, TEST_DATABASE_URL, userId, withSetup } from "./db-helpers";

const url = TEST_DATABASE_URL ? new URL(TEST_DATABASE_URL) : null;
const enabled = Boolean(
  url &&
  ["/ajix_restricted_invite_qa", "/ajix_workspace_class_invite_final_qa"].includes(url.pathname) &&
  url.hostname === "127.0.0.1" &&
  !url.search,
);
afterAll(closePool);

describe.skipIf(!enabled)("transactional link-only restricted invitations", () => {
  it("binds reservation and acceptance to confirmed identity and the same active capacity", async () => {
    const org = await orgId("falcon-interiors"),
      other = await orgId("oasis-realty"),
      staff = await userId("admin@ajix.dev"),
      member = await userId("sara@falcon.dev");
    const invited = randomUUID(),
      wrong = randomUUID(),
      unconfirmed = randomUUID();
    const email = invited + "@example.test",
      otherEmail = wrong + "@example.test",
      unconfirmedEmail = unconfirmed + "@example.test";
    let sub = "",
      version = "",
      role = "",
      membership = "";
    await withSetup(
      async (db) => {
        const s = (
          await db.query(
            "select id,package_version_id from public.subscriptions where organization_id=$1 and status='active'",
            [org],
          )
        ).rows[0];
        sub = s.id;
        version = s.package_version_id;
        const m = (
          await db.query(
            "select id,role_id from public.organization_memberships where organization_id=$1 and user_id=$2",
            [org, member],
          )
        ).rows[0];
        role = m.role_id;
        membership = m.id;
        await db.query(
          "insert into auth.users(id,email,email_confirmed_at) values($1,$2,now()),($3,$4,now()),($5,$6,null)",
          [invited, email, wrong, otherEmail, unconfirmed, unconfirmedEmail],
        );
        await db.query(
          "insert into private.package_version_license_terms(package_version_id,license_key,seat_capacity) values($1,'lite',1),($1,'billing',1) on conflict do nothing",
          [version],
        );
      },
      { email: "admin@ajix.dev", aal: "aal2" },
      async (db) => {
        const run = async (q: string, v: unknown[]) => (await db.query(q, v)).rows[0].v;
        const actor = async (id: string, aal: string) => {
          await db.query("set local role authenticated");
          await db.query("select set_config('request.jwt.claims',$1,true)", [
            JSON.stringify({ sub: id, role: "authenticated", aal }),
          ]);
        };
        const issue = "select public.issue_restricted_license_link($1,$2,$3,$4,$5,$6,$7,$8,true) v";
        const accept = "select public.accept_restricted_license_link($1) v";
        const approvals: Record<string, string> = {};
        const contract = (await run("select public.review_restricted_license_capacity($1,$2) v", [org, sub])).contract;
        for (const k of ["lite", "billing"]) {
          expect(
            await run("select public.prepare_restricted_license_capacity($1,$2,$3,null,1,true) v", [sub, version, k]),
          ).toBe("prepared");
          expect(
            await run("select public.approve_restricted_license_capacity($1,$2,$3,$4,1,null,$5,true) v", [
              org,
              sub,
              k,
              version,
              contract,
            ]),
          ).toBe("approved");
          const review = await run("select public.read_restricted_license_launch_review($1,$2) v", [org, sub]);
          approvals[k] = review.entries.find((e: { license_key: string }) => e.license_key === k).approved_at;
          expect(
            await run("select public.set_restricted_license_launch_review($1,$2,$3,$4,$5,false,true,true) v", [
              org,
              sub,
              version,
              k,
              approvals[k],
            ]),
          ).toBe("opt_in_recorded");
        }
        const create = (target: string, kind: "lite" | "billing" = "lite") =>
          run(issue, [org, sub, version, role, kind, approvals[kind], target, kind === "lite"]);
        expect(await create(email)).toEqual({ status: "launch_disabled" });
        await db.query("reset role");
        await db.query("update private.restricted_license_runtime set enabled=true where singleton");
        await actor(staff, "aal1");
        await expectDbError(db, issue, [org, sub, version, role, "lite", approvals.lite, email, true], /permission/i);
        await actor(staff, "aal2");
        expect(await run(issue, [other, sub, version, role, "lite", approvals.lite, email, true])).toEqual({
          status: "unavailable",
        });
        expect(await create(unconfirmedEmail)).toEqual({ status: "unavailable" });
        const first = await create(email);
        expect(first).toMatchObject({ status: "issued", token: expect.stringMatching(/^rl_[a-f0-9]{64}$/) });
        expect(await create(email)).toEqual({ status: "existing_access_or_invite" });
        expect(await create(otherEmail)).toEqual({ status: "over_capacity" });
        expect(
          await run("select public.change_restricted_workspace_license($1,$2,$3,'full','lite',$4,true,true) v", [
            org,
            sub,
            membership,
            approvals.lite,
          ]),
        ).toBe("over_capacity");
        await actor(wrong, "aal2");
        expect(await run(accept, [first.token])).toEqual({ status: "unavailable" });
        await actor(invited, "aal1");
        await expectDbError(db, accept, [first.token], /permission/i);
        await actor(staff, "aal2");
        expect(await run("select public.revoke_restricted_license_link($1,$2) v", [org, first.invite_id])).toBe(
          "revoked",
        );
        await actor(invited, "aal2");
        expect(await run(accept, [first.token])).toEqual({ status: "unavailable" });
        await actor(staff, "aal2");
        const second = await create(email);
        await db.query("reset role");
        await db.query(
          "update private.restricted_license_invites set expires_at=now()-interval '1 minute' where id=$1",
          [second.invite_id],
        );
        await actor(invited, "aal2");
        expect(await run(accept, [second.token])).toEqual({ status: "unavailable" });
        await actor(staff, "aal2");
        const stale = await create(email);
        expect(stale.status).toBe("issued");
        const projection = "select public.preview_restricted_member_change($1,$2,$3,'full','lite',true) v";
        expect(await run(projection, [org, sub, membership])).toEqual({ status: "over_capacity" });
        const setReview = "select public.set_restricted_license_launch_review($1,$2,$3,'lite',$4,$5,$6,true) v";
        expect(await run(setReview, [org, sub, version, approvals.lite, true, false])).toBe("opt_in_revoked");
        await actor(invited, "aal2");
        expect(await run(accept, [stale.token])).toEqual({ status: "not_approved" });
        await actor(staff, "aal2");
        expect(await run("select public.revoke_restricted_license_link($1,$2) v", [org, stale.invite_id])).toBe(
          "revoked",
        );
        expect(await run(setReview, [org, sub, version, approvals.lite, false, true])).toBe("opt_in_recorded");
        const last = await create(email);
        expect(last.status).toBe("issued");
        await actor(invited, "aal2");
        expect(await run(accept, [last.token])).toEqual({
          status: "accepted",
          license_key: "lite",
          organization_id: org,
          subscription_id: sub,
        });
        expect(await run(accept, [last.token])).toEqual({ status: "unavailable" });
        expect((await run("select public.discover_restricted_workspaces() v", []))[0]).toMatchObject({
          organization_id: org,
          license_key: "lite",
          can_update_tasks: true,
        });
        await actor(staff, "aal2");
        const bill = await create(otherEmail, "billing");
        await actor(wrong, "aal2");
        expect(await run(accept, [bill.token])).toMatchObject({ status: "accepted", license_key: "billing" });
        expect(await run("select public.workspace_billing_only_summary($1,$2) v", [org, sub])).toMatchObject({
          subscription_id: sub,
        });
        await db.query("reset role");
        expect(
          (await db.query("select count(*)::int v from private.restricted_membership_change_tickets")).rows[0].v,
        ).toBe(0);
        expect(
          (
            await db.query(
              "select count(*)::int v from public.invitations where organization_id=$1 and email::text=any($2)",
              [org, [email, otherEmail]],
            )
          ).rows[0].v,
        ).toBe(0);
        expect(
          (await db.query("select token_hash from private.restricted_license_invites where id=$1", [last.invite_id]))
            .rows[0].token_hash,
        ).not.toContain(last.token);
      },
    );
  });
});
