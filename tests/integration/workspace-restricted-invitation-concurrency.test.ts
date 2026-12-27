import { randomUUID } from "node:crypto";
import type { PoolClient } from "pg";
import { afterAll, describe, expect, it } from "vitest";
import { closePool, getPool, orgId, TEST_DATABASE_URL, userId } from "./db-helpers";

const target = TEST_DATABASE_URL ? new URL(TEST_DATABASE_URL) : null;
afterAll(closePool);
describe.skipIf(
  process.env.AJIX_WORKSPACE_CLASS_INVITE_RACE !== "1" ||
    !target ||
    target.hostname !== "127.0.0.1" ||
    target.port !== "55439" ||
    target.pathname !== "/ajix_workspace_class_invite_final_qa" ||
    Boolean(target.search),
)("class invitation durable generation races (disposable committed fixture only)", () => {
  it("serializes Full/restricted in both orders and the last restricted reservation", async () => {
    const org = await orgId("falcon-interiors"),
      admin = await userId("owner@falcon.dev"),
      staff = await userId("admin@ajix.dev"),
      employee = await userId("sara@falcon.dev");
    const x = randomUUID(),
      y = randomUUID(),
      z = randomUUID(),
      factor = randomUUID();
    const email = (id: string) => id + "@example.test";
    const fixture = await getPool().connect(),
      a = await getPool().connect(),
      b = await getPool().connect();
    let sub = "",
      version = "",
      role = "",
      approval = "";
    const run = async (db: PoolClient, sql: string, args: unknown[]) => (await db.query(sql, args)).rows[0].v;
    const as = async (db: PoolClient, id: string) => {
      await db.query("set local role authenticated");
      await db.query("select set_config('request.jwt.claims',$1,true)", [
        JSON.stringify({ sub: id, role: "authenticated", aal: "aal2" }),
      ]);
    };
    const restricted = (db: PoolClient, id: string) =>
      run(db, "select public.workspace_issue_restricted_license_link($1,$2,$3,$4,'lite',$5,$6,true,true) v", [
        org,
        sub,
        version,
        role,
        approval,
        email(id),
      ]);
    const full = (db: PoolClient, id: string) =>
      run(db, "select public.create_org_invitation($1,$2,$3,null,null) v", [org, email(id), role]);
    try {
      // This DB is a uniquely named disposable clone; committed fixture is needed
      // to observe two transactions. No external delivery or real account creation.
      await fixture.query("begin");
      const plan = (
        await fixture.query(
          "select id,package_version_id from public.subscriptions where organization_id=$1 and status='active'",
          [org],
        )
      ).rows[0];
      sub = plan.id;
      version = plan.package_version_id;
      role = (
        await fixture.query(
          "select role_id from public.organization_memberships where organization_id=$1 and user_id=$2",
          [org, employee],
        )
      ).rows[0].role_id;
      await fixture.query(
        "create table if not exists auth.mfa_factors(id uuid primary key,user_id uuid not null,status text not null)",
      );
      await fixture.query("insert into auth.mfa_factors(id,user_id,status) values($1,$2,'verified')", [factor, admin]);
      for (const id of [x, y, z])
        await fixture.query("insert into auth.users(id,email,email_confirmed_at) values($1,$2,now())", [id, email(id)]);
      await fixture.query(
        "insert into private.package_version_license_terms(package_version_id,license_key,seat_capacity) values($1,'lite',1) on conflict do nothing",
        [version],
      );
      await fixture.query("update private.restricted_license_runtime set enabled=true where singleton");
      await as(fixture, staff);
      const contract = (await run(fixture, "select public.review_restricted_license_capacity($1,$2) v", [org, sub]))
        .contract;
      expect(
        await run(fixture, "select public.prepare_restricted_license_capacity($1,$2,'lite',null,1,true) v", [
          sub,
          version,
        ]),
      ).toBe("prepared");
      expect(
        await run(fixture, "select public.approve_restricted_license_capacity($1,$2,'lite',$3,1,null,$4,true) v", [
          org,
          sub,
          version,
          contract,
        ]),
      ).toBe("approved");
      approval = (
        await run(fixture, "select public.read_restricted_license_launch_review($1,$2) v", [org, sub])
      ).entries.find((e: { license_key: string }) => e.license_key === "lite").approved_at;
      await run(fixture, "select public.set_restricted_license_launch_review($1,$2,$3,'lite',$4,false,true,true) v", [
        org,
        sub,
        version,
        approval,
      ]);
      await fixture.query("commit");
      const race = async (first: () => Promise<unknown>, second: () => Promise<unknown>) => {
        await a.query("begin");
        await b.query("begin");
        await a.query("set local statement_timeout='10s'");
        await b.query("set local statement_timeout='10s'");
        await as(a, admin);
        await as(b, admin);
        const pid = (await b.query("select pg_backend_pid() pid")).rows[0].pid;
        const winner = await first();
        const pending = second().then(
          (result) => ({ result }),
          (error: unknown) => ({ error: error instanceof Error ? error.message : String(error) }),
        );
        try {
          let blocked = false;
          for (let i = 0; i < 35; i++) {
            const state = (await fixture.query("select wait_event_type from pg_stat_activity where pid=$1", [pid]))
              .rows[0];
            if (state?.wait_event_type === "Lock") {
              blocked = true;
              break;
            }
            await new Promise((resolve) => setTimeout(resolve, 100));
          }
          expect(blocked).toBe(true);
          await a.query("commit");
          const loser = await pending;
          if ("error" in loser) await b.query("rollback");
          else await b.query("commit");
          return { winner, loser };
        } finally {
          await a.query("rollback");
          await pending;
          await b.query("rollback");
        }
      };
      const first = await race(
        () => restricted(a, x),
        () => full(b, x),
      );
      expect(first.winner).toMatchObject({ status: "issued" });
      expect(first.loser).toMatchObject({ error: expect.stringMatching(/pending restricted invitation/i) });
      expect(
        (
          await fixture.query(
            "select count(*)::int n from public.invitations where organization_id=$1 and lower(email::text)=$2 and status='pending'",
            [org, email(x)],
          )
        ).rows[0].n,
      ).toBe(0);
      const linkId = (
        await fixture.query(
          "select id from private.restricted_license_invites where organization_id=$1 and recipient=$2 and status='pending'",
          [org, x],
        )
      ).rows[0].id;
      await fixture.query("begin");
      await as(fixture, admin);
      expect(await run(fixture, "select public.workspace_revoke_restricted_license_link($1,$2) v", [org, linkId])).toBe(
        "revoked",
      );
      await fixture.query("commit");
      const reverse = await race(
        () => full(a, y),
        () => restricted(b, y),
      );
      expect(reverse.winner).toEqual(expect.any(String));
      expect(reverse.loser).toEqual({ result: { status: "existing_access_or_invite" } });
      const last = await race(
        () => restricted(a, x),
        () => restricted(b, z),
      );
      expect(last.winner).toMatchObject({ status: "issued" });
      expect(last.loser).toEqual({ result: { status: "over_capacity" } });
    } finally {
      await a.query("rollback").catch(() => {});
      await b.query("rollback").catch(() => {});
      await fixture.query("rollback").catch(() => {});
      // Only synthetic reservations/identity fixture rows, never a real target.
      await fixture.query("begin");
      try {
        await fixture.query(
          "delete from public.invitations where organization_id=$1 and lower(email::text)=any($2::text[])",
          [org, [x, y, z].map(email)],
        );
        await fixture.query(
          "delete from private.restricted_license_invites where organization_id=$1 and recipient=any($2::uuid[])",
          [org, [x, y, z]],
        );
        await fixture.query("delete from auth.mfa_factors where id=$1", [factor]);
        await fixture.query("delete from auth.users where id=any($1::uuid[])", [[x, y, z]]);
        await fixture.query("update private.restricted_license_runtime set enabled=false where singleton");
        await fixture.query("commit");
      } catch (error) {
        await fixture.query("rollback");
        throw error;
      } finally {
        a.release();
        b.release();
        fixture.release();
      }
    }
  }, 30000);
});
