import { randomUUID } from "node:crypto";
import type { PoolClient } from "pg";
import { afterAll, describe, expect, it } from "vitest";
import { closePool, getPool, orgId, TEST_DATABASE_URL, userId } from "./db-helpers";
import { reassignDisposableOperationalWork } from "./restricted-license-fixture";

const url = TEST_DATABASE_URL ? new URL(TEST_DATABASE_URL) : null;
const enabled = Boolean(
  process.env.AJIX_RESTRICTED_CONCURRENCY === "1" &&
  url &&
  url.pathname === "/ajix_restricted_concurrency_qa" &&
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
async function waitForLock(db: PoolClient, pid: number, settled: () => boolean) {
  for (let i = 0; i < 50; i++) {
    if (settled()) return;
    const { rows } = await db.query("select wait_event_type from pg_stat_activity where pid=$1", [pid]);
    if (rows[0]?.wait_event_type === "Lock") return;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error("Second operation did not block on a transaction lock");
}
type Outcome = { result: unknown } | { error: string };
async function outcome(operation: Promise<unknown>): Promise<Outcome> {
  try {
    return { result: await operation };
  } catch (error) {
    return { error: error instanceof Error ? error.message : String(error) };
  }
}

describe.skipIf(!enabled)("final restricted licensing concurrency, fresh disposable clone only", () => {
  it.each(["read committed", "repeatable read", "serializable"] as const)(
    "enforces capacity, work ownership and Full restoration at %s",
    async (isolation) => {
      const org = await orgId("falcon-interiors");
      const staff = await userId("admin@ajix.dev"),
        owner = await userId("owner@falcon.dev");
      const setup = await getPool().connect(),
        a = await getPool().connect(),
        b = await getPool().connect();
      const run = async (db: PoolClient, sql: string, values: unknown[]) => (await db.query(sql, values)).rows[0].v;
      const q = "select public.change_restricted_workspace_license($1,$2,$3,$4,$5,$6,$7,true) v";
      const approvals: Record<string, string> = {};
      let sub = "",
        version = "",
        left = "",
        right = "",
        leftUser = "",
        rightUser = "",
        stateBefore: number | null = null;
      const race = async (
        firstActor: string,
        secondActor: string,
        firstAction: () => Promise<unknown>,
        secondAction: () => Promise<unknown>,
      ) => {
        await a.query("begin isolation level " + isolation);
        await b.query("begin isolation level " + isolation);
        await a.query("set local lock_timeout='8s'");
        await b.query("set local lock_timeout='8s'");
        await actor(a, firstActor);
        await actor(b, secondActor);
        const {
          rows: [who],
        } = await b.query("select pg_backend_pid() pid");
        const result = await firstAction();
        let finished: Outcome | undefined;
        const waiting = outcome(secondAction()).then((value) => (finished = value));
        try {
          await waitForLock(setup, who.pid, () => finished !== undefined);
          await a.query("commit");
          const second = await waiting;
          await b.query("rollback");
          return { first: result, second };
        } finally {
          await a.query("rollback");
          await waiting;
          await b.query("rollback");
        }
      };
      const one = async (id: string, from: string, to: string, approval?: string, write = false) => {
        await setup.query("begin");
        try {
          await actor(setup, staff);
          const result = await run(setup, q, [org, sub, id, from, to, approval ?? null, write]);
          await setup.query("commit");
          return result;
        } catch (e) {
          await setup.query("rollback");
          throw e;
        }
      };
      const assertSecondary = (value: Outcome, expected: string) => {
        if ("error" in value) expect(value.error).toMatch(/serializ|seat limit reached|eligible owner/i);
        else expect([expected, "conflict"]).toContain(value.result);
      };
      try {
        await setup.query("begin");
        const {
          rows: [contract],
        } = await setup.query(
          "select id,package_version_id,user_limit from public.subscriptions where organization_id=$1 and status='active'",
          [org],
        );
        sub = contract.id;
        version = contract.package_version_id;
        stateBefore = contract.user_limit;
        leftUser = randomUUID();
        rightUser = randomUUID();
        left = randomUUID();
        right = randomUUID();
        await setup.query("insert into auth.users(id,email) values($1,$3),($2,$4)", [
          leftUser,
          rightUser,
          leftUser + "@example.test",
          rightUser + "@example.test",
        ]);
        const role = randomUUID();
        await setup.query(
          "insert into public.organization_roles(id,organization_id,key,name) values($1,$2,$3,'Synthetic QA')",
          [role, org, "qa_conc_" + role.replaceAll("-", "")],
        );
        await setup.query(
          "insert into public.role_permissions(organization_id,role_id,permission_key,scope) values($1,$2,'activities.read','own'),($1,$2,'activities.update','own')",
          [org, role],
        );
        await setup.query(
          "insert into public.organization_memberships(id,organization_id,user_id,role_id,status) values($1,$2,$3,$4,'active'),($5,$2,$6,$4,'active')",
          [left, org, leftUser, role, right, rightUser],
        );
        await setup.query(
          "insert into private.package_version_license_terms(package_version_id,license_key,seat_capacity) values($1,'lite',1),($1,'billing',1) on conflict do nothing",
          [version],
        );
        await setup.query("update private.restricted_license_runtime set enabled=true where singleton");
        await actor(setup, staff);
        const snapshot = (await run(setup, "select public.review_restricted_license_capacity($1,$2) v", [org, sub]))
          .contract;
        for (const kind of ["lite", "billing"]) {
          const current = (
            await run(setup, "select public.review_restricted_license_capacity($1,$2) v", [org, sub])
          ).terms.find((e: { license_key: string }) => e.license_key === kind);
          if (current.prepared_quantity !== 1)
            expect(
              await run(setup, "select public.prepare_restricted_license_capacity($1,$2,$3,$4,1,true) v", [
                sub,
                version,
                kind,
                current.prepared_quantity,
              ]),
            ).toBe("prepared");
          if (current.approved_quantity !== 1)
            expect(
              await run(setup, "select public.approve_restricted_license_capacity($1,$2,$3,$4,1,null,$5,true) v", [
                org,
                sub,
                kind,
                version,
                snapshot,
              ]),
            ).toBe("approved");
          const review = (
            await run(setup, "select public.read_restricted_license_launch_review($1,$2) v", [org, sub])
          ).entries.find((e: { license_key: string }) => e.license_key === kind);
          approvals[kind] = review.approved_at;
          if (!review.opt_in_recorded)
            expect(
              await run(setup, "select public.set_restricted_license_launch_review($1,$2,$3,$4,$5,false,true,true) v", [
                org,
                sub,
                version,
                kind,
                approvals[kind],
              ]),
            ).toBe("opt_in_recorded");
        }
        await setup.query("commit");

        const cap = await race(
          staff,
          staff,
          () => run(a, q, [org, sub, left, "full", "lite", approvals.lite, true]),
          () => run(b, q, [org, sub, right, "full", "lite", approvals.lite, true]),
        );
        expect(cap.first).toBe("changed");
        assertSecondary(cap.second, "over_capacity");
        expect(await one(right, "full", "lite", approvals.lite, true)).toBe("over_capacity");
        expect(await one(left, "lite", "full")).toBe("changed");

        const put = (db: PoolClient, id: string, kind: "task" | "call", assignee: string) =>
          db.query(
            "insert into public.activities(subject,organization_id,type,owner_id) values('Synthetic race work '||$1,$2,$3,$4) returning id",
            [id, org, kind, assignee],
          );
        const before = randomUUID();
        const assignmentFirst = await race(
          owner,
          staff,
          async () => {
            await put(a, before, "call", leftUser);
            return "assigned";
          },
          () => run(b, q, [org, sub, left, "full", "lite", approvals.lite, true]),
        );
        expect(assignmentFirst.first).toBe("assigned");
        assertSecondary(assignmentFirst.second, "work_reassignment_required");
        expect(await one(left, "full", "lite", approvals.lite, true)).toBe("work_reassignment_required");
        await setup.query("begin");
        await reassignDisposableOperationalWork(setup, org, leftUser, owner);
        await setup.query("commit");

        const after = randomUUID();
        const downgradeFirst = await race(
          staff,
          owner,
          () => run(a, q, [org, sub, right, "full", "billing", approvals.billing, false]),
          async () => {
            await put(b, after, "task", rightUser);
            return "assigned";
          },
        );
        expect(downgradeFirst.first).toBe("changed");
        expect(downgradeFirst.second).toMatchObject({ error: expect.stringMatching(/serializ|eligible owner/i) });
        expect(await one(left, "full", "lite", approvals.lite, true)).toBe("changed");

        const live = randomUUID();
        const assignmentRevocation = await race(
          owner,
          staff,
          async () => {
            await put(a, live, "task", leftUser);
            return "assigned";
          },
          () => run(b, q, [org, sub, left, "lite", "revoke", null, false]),
        );
        expect(assignmentRevocation.first).toBe("assigned");
        assertSecondary(assignmentRevocation.second, "work_reassignment_required");
        expect(await one(left, "lite", "revoke")).toBe("work_reassignment_required");
        await setup.query("begin");
        await reassignDisposableOperationalWork(setup, org, leftUser, owner);
        await setup.query("commit");

        await setup.query(
          "update public.subscriptions s set user_limit=(select count(*)+1 from public.organization_memberships m where m.organization_id=$2 and m.status='active' and m.license_key='full') where s.id=$1",
          [sub, org],
        );
        const restore = await race(
          staff,
          staff,
          () => run(a, q, [org, sub, left, "lite", "full", null, false]),
          () => run(b, q, [org, sub, right, "billing", "full", null, false]),
        );
        expect(restore.first).toBe("changed");
        expect(restore.second).toMatchObject({ error: expect.stringMatching(/serializ|seat limit reached/i) });
        expect(await one(right, "billing", "revoke")).toBe("revoked");
        const counts = (
          await setup.query(
            "select count(*) filter(where license_key='full' and status='active')::int active,count(*) filter(where license_key<>'full')::int restricted from organization_memberships where id=any($1)",
            [[left, right]],
          )
        ).rows[0];
        expect(counts).toEqual({ active: 1, restricted: 0 });
      } finally {
        await a.query("rollback");
        await b.query("rollback");
        await setup.query("rollback");
        await setup.query("update private.restricted_license_runtime set enabled=false where singleton");
        if (sub) await setup.query("update public.subscriptions set user_limit=$2 where id=$1", [sub, stateBefore]);
        for (const id of [left, right])
          if (id)
            await setup.query("delete from public.organization_memberships where id=$1 and license_key='full'", [id]);
        a.release();
        b.release();
        setup.release();
      }
    },
    90000,
  );
});
