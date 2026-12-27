import { randomUUID } from "node:crypto";
import type { PoolClient } from "pg";
import { afterAll, describe, expect, it } from "vitest";
import { closePool, getPool, orgId, TEST_DATABASE_URL, userId } from "./db-helpers";

const url = TEST_DATABASE_URL ? new URL(TEST_DATABASE_URL) : null;
const enabled = Boolean(
  process.env.AJIX_RESTRICTED_LINK_CONCURRENCY === "1" &&
  url &&
  ["/ajix_restricted_link_concurrency_qa", "/ajix_restricted_link_concurrency_final_qa"].includes(url.pathname) &&
  url.hostname === "127.0.0.1" &&
  !url.search,
);
afterAll(closePool);

async function actor(db: PoolClient, id: string) {
  await db.query("set local role authenticated");
  await db.query("select set_config('request.jwt.claims',$1,true)", [
    JSON.stringify({ sub: id, aal: "aal2", role: "authenticated" }),
  ]);
}
async function waitForLock(observer: PoolClient, pid: number) {
  for (let i = 0; i < 25; i++) {
    const r = await observer.query("select wait_event_type from pg_stat_activity where pid=$1", [pid]);
    if (r.rows[0]?.wait_event_type === "Lock") return;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error("Second invitation transaction did not reach the expected lock");
}

describe.skipIf(!enabled)("restricted link reservation concurrency", () => {
  it("serializes last reservation, concurrent acceptance/revocation and expiry after a generation wait", async () => {
    const org = await orgId("falcon-interiors"),
      staff = await userId("admin@ajix.dev"),
      employee = await userId("sara@falcon.dev");
    const x = randomUUID(),
      y = randomUUID(),
      ex = x + "@example.test",
      ey = y + "@example.test";
    const setup = await getPool().connect(),
      a = await getPool().connect(),
      b = await getPool().connect();
    const run = async (db: PoolClient, sql: string, params: unknown[]) => (await db.query(sql, params)).rows[0].v;
    const issue = "select public.issue_restricted_license_link($1,$2,$3,$4,'lite',$5,$6,true,true) v";
    const accept = "select public.accept_restricted_license_link($1) v";
    const revoke = "select public.revoke_restricted_license_link($1,$2) v";
    let approval = "",
      sub = "",
      version = "",
      role = "",
      membership = "";
    const link = (db: PoolClient, email: string) => run(db, issue, [org, sub, version, role, approval, email]);
    const race = async (
      first: string,
      second: string,
      aOp: () => Promise<unknown>,
      bOp: () => Promise<unknown>,
      delay = 0,
    ) => {
      await a.query("begin");
      await b.query("begin");
      await a.query("set local statement_timeout='8s'");
      await b.query("set local statement_timeout='8s'");
      await actor(a, first);
      await actor(b, second);
      const pid = (await b.query("select pg_backend_pid() pid")).rows[0].pid;
      const v = await aOp();
      const pending = bOp().then(
        (result) => ({ result }),
        (error: unknown) => ({ error: error instanceof Error ? error.message : String(error) }),
      );
      try {
        await waitForLock(setup, pid);
        if (delay) await new Promise((resolve) => setTimeout(resolve, delay));
        await a.query("commit");
        const result = await pending;
        await b.query("commit");
        return { winner: v, loser: result };
      } finally {
        await a.query("rollback");
        await pending;
        await b.query("rollback");
      }
    };
    const as = async (id: string, action: () => Promise<unknown>) => {
      await setup.query("begin");
      try {
        await actor(setup, id);
        const value = await action();
        await setup.query("commit");
        return value;
      } catch (e) {
        await setup.query("rollback");
        throw e;
      }
    };
    try {
      await setup.query("begin");
      await setup.query("insert into auth.users(id,email,email_confirmed_at) values($1,$2,now()),($3,$4,now())", [
        x,
        ex,
        y,
        ey,
      ]);
      const s = (
        await setup.query(
          "select id,package_version_id from public.subscriptions where organization_id=$1 and status='active'",
          [org],
        )
      ).rows[0];
      sub = s.id;
      version = s.package_version_id;
      const m = (
        await setup.query(
          "select id,role_id from public.organization_memberships where organization_id=$1 and user_id=$2",
          [org, employee],
        )
      ).rows[0];
      role = m.role_id;
      membership = m.id;
      await setup.query(
        "insert into private.package_version_license_terms(package_version_id,license_key,seat_capacity) values($1,'lite',1) on conflict do nothing",
        [version],
      );
      await setup.query("update private.restricted_license_runtime set enabled=true where singleton");
      await actor(setup, staff);
      const contract = (await run(setup, "select public.review_restricted_license_capacity($1,$2) v", [org, sub]))
        .contract;
      expect(
        await run(setup, "select public.prepare_restricted_license_capacity($1,$2,'lite',null,1,true) v", [
          sub,
          version,
        ]),
      ).toBe("prepared");
      expect(
        await run(setup, "select public.approve_restricted_license_capacity($1,$2,'lite',$3,1,null,$4,true) v", [
          org,
          sub,
          version,
          contract,
        ]),
      ).toBe("approved");
      approval = (
        await run(setup, "select public.read_restricted_license_launch_review($1,$2) v", [org, sub])
      ).entries.find((r: { license_key: string }) => r.license_key === "lite").approved_at;
      await run(setup, "select public.set_restricted_license_launch_review($1,$2,$3,'lite',$4,false,true,true) v", [
        org,
        sub,
        version,
        approval,
      ]);
      await setup.query("commit");

      const competing = await race(
        staff,
        staff,
        () => link(a, ex),
        () => link(b, ey),
      );
      expect(competing.winner).toMatchObject({ status: "issued" });
      expect(competing.loser).toEqual({ result: { status: "over_capacity" } });
      const issued = competing.winner as { invite_id: string; token: string };
      const meta = "select public.restricted_link_management_metadata($1,$2) v";
      const details = (await as(staff, () => run(setup, meta, [org, sub]))) as { links: Record<string, unknown>[] };
      const listed = details.links.find((entry) => entry.id === issued.invite_id);
      expect(listed).toMatchObject({ license_key: "lite", state: "pending", recipient_hint: ex[0] + "***@***" });
      expect(listed).not.toHaveProperty("token");
      expect(listed).not.toHaveProperty("token_hash");
      expect(listed).not.toHaveProperty("email");
      const p = "select public.preview_restricted_link_issue($1,$2,$3,$4,'lite',true) v";
      expect(await as(staff, () => run(setup, p, [org, sub, version, role]))).toMatchObject({
        status: "over_capacity",
        reserved: 1,
        active: 0,
      });
      const revokeWins = await race(
        staff,
        x,
        () => run(a, revoke, [org, issued.invite_id]),
        () => run(b, accept, [issued.token]),
      );
      expect(revokeWins).toEqual({ winner: "revoked", loser: { result: { status: "unavailable" } } });

      const conversion = "select public.change_restricted_workspace_license($1,$2,$3,'full','lite',$4,true,true) v";
      const linkWins = await race(
        staff,
        staff,
        () => link(a, ex),
        () => run(b, conversion, [org, sub, membership, approval]),
      );
      expect(linkWins.winner).toMatchObject({ status: "issued" });
      expect(linkWins.loser).toEqual({ result: "over_capacity" });
      const expires = linkWins.winner as { invite_id: string; token: string };
      await setup.query(
        "update private.restricted_license_invites set expires_at=clock_timestamp()+interval '2 seconds' where id=$1",
        [expires.invite_id],
      );
      await a.query("begin");
      await a.query("select private.advance_organization_seat_generation($1)", [org]);
      await b.query("begin");
      await actor(b, x);
      const bPid = (await b.query("select pg_backend_pid() pid")).rows[0].pid;
      const timed = run(b, accept, [expires.token]).then(
        (result) => ({ result }),
        (error: unknown) => ({ error: String(error) }),
      );
      try {
        await waitForLock(setup, bPid);
        await new Promise((resolve) => setTimeout(resolve, 2100));
        await a.query("commit");
        expect(await timed).toEqual({ result: { status: "unavailable" } });
        await b.query("commit");
      } finally {
        await a.query("rollback");
        await timed;
        await b.query("rollback");
      }

      const created = (await as(staff, () => link(setup, ey))) as { status: string; invite_id: string; token: string };
      expect(created.status).toBe("issued");
      const acceptWins = await race(
        y,
        staff,
        () => run(a, accept, [created.token]),
        () => run(b, revoke, [org, created.invite_id]),
      );
      expect(acceptWins.winner).toMatchObject({ status: "accepted", license_key: "lite" });
      expect(acceptWins.loser).toEqual({ result: "unavailable" });
      const acceptedMember = (
        await setup.query("select id from public.organization_memberships where organization_id=$1 and user_id=$2", [
          org,
          y,
        ])
      ).rows[0].id;
      expect(
        await as(staff, () =>
          run(setup, "select public.change_restricted_workspace_license($1,$2,$3,'lite','revoke',null,false,true) v", [
            org,
            sub,
            acceptedMember,
          ]),
        ),
      ).toBe("revoked");
    } finally {
      await setup.query("rollback");
      await a.query("rollback");
      await b.query("rollback");
      await setup.query("update private.restricted_license_runtime set enabled=false where singleton");
      a.release();
      b.release();
      setup.release();
    }
  }, 60000);
});
