import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { closePool, expectDbError, orgId, TEST_DATABASE_URL, userId, withSetup } from "./db-helpers";

const target = TEST_DATABASE_URL ? new URL(TEST_DATABASE_URL) : null;
afterAll(closePool);
describe.skipIf(
  !target ||
    target.hostname !== "127.0.0.1" ||
    target.port !== "55439" ||
    target.pathname !== "/ajix_workspace_employee_mfa_review_qa" ||
    Boolean(target.search),
)("current workspace employee MFA enrollment review", () => {
  it("returns only verified-factor metadata to a current same-tenant admin with current MFA", async () => {
    const org = await orgId("falcon-interiors"),
      other = await orgId("oasis-realty");
    const admin = await userId("owner@falcon.dev"),
      employee = await userId("sara@falcon.dev"),
      peer = await userId("rahul@falcon.dev"),
      foreign = await userId("owner@oasis.dev");
    const factor = randomUUID(),
      memberFactor = randomUUID(),
      peerFactor = randomUUID(),
      foreignFactor = randomUUID(),
      inactive = randomUUID();
    let memberId = "",
      peerId = "",
      foreignId = "",
      adminId = "",
      inactiveId = "",
      count = 0,
      verified = 0;
    await withSetup(
      async (db) => {
        await db.query(
          "create table if not exists auth.mfa_factors(id uuid primary key,user_id uuid not null,status text not null)",
        );
        await db.query(
          "insert into auth.mfa_factors(id,user_id,status) values($1,$2,'verified'),($3,$4,'verified'),($5,$6,'unverified'),($7,$8,'verified')",
          [factor, admin, memberFactor, employee, peerFactor, peer, foreignFactor, foreign],
        );
        const lookup = async (o: string, u: string) =>
          (
            await db.query(
              "select id,role_id from public.organization_memberships where organization_id=$1 and user_id=$2",
              [o, u],
            )
          ).rows[0];
        const row = await lookup(org, employee);
        memberId = row.id;
        peerId = (await lookup(org, peer)).id;
        foreignId = (await lookup(other, foreign)).id;
        adminId = (await lookup(org, admin)).id;
        await db.query("insert into auth.users(id,email,email_confirmed_at) values($1,$2,statement_timestamp())", [
          inactive,
          inactive + "@example.test",
        ]);
        inactiveId = (
          await db.query(
            "insert into public.organization_memberships(organization_id,user_id,role_id,status) values($1,$2,$3,'deactivated') returning id",
            [org, inactive, row.role_id],
          )
        ).rows[0].id;
        await db.query("insert into auth.mfa_factors(id,user_id,status) values($1,$2,'verified')", [
          randomUUID(),
          inactive,
        ]);
        const counts = (
          await db.query(
            "select count(*)::int total, count(*) filter(where exists(select 1 from auth.mfa_factors f where f.user_id=m.user_id and f.status='verified'))::int verified from public.organization_memberships m where m.organization_id=$1 and m.status='active'",
            [org],
          )
        ).rows[0];
        count = counts.total;
        verified = counts.verified;
      },
      { email: "owner@falcon.dev", aal: "aal2" },
      async (db) => {
        const query = "select public.workspace_employee_mfa_review($1,$2) v";
        const read = async (o: string, m: string | null) => (await db.query(query, [o, m])).rows[0].v;
        const as = async (u: string, aal = "aal2") => {
          await db.query("set local role authenticated");
          await db.query("select set_config('request.jwt.claims',$1,true)", [
            JSON.stringify({ sub: u, role: "authenticated", aal }),
          ]);
        };
        expect(await read(org, null)).toEqual({
          kind: "summary",
          total: count,
          verified,
          without_verified: count - verified,
        });
        expect(await read(org, memberId)).toEqual({ kind: "member", verified: true });
        expect(await read(org, peerId)).toEqual({ kind: "member", verified: false });
        await expectDbError(db, query, [org, foreignId], /permission/i);
        await expectDbError(db, query, [org, inactiveId], /permission/i);
        await expectDbError(db, query, [org, adminId], /permission/i);
        await expectDbError(db, query, [other, foreignId], /permission/i);
        await as(employee);
        await expectDbError(db, query, [org, null], /permission/i);
        await as(admin, "aal1");
        await expectDbError(db, query, [org, null], /permission/i);
        await db.query("reset role");
        await db.query("delete from auth.mfa_factors where id=$1", [memberFactor]);
        await as(admin);
        expect(await read(org, memberId)).toEqual({ kind: "member", verified: false });
        expect(await read(org, null)).toEqual({
          kind: "summary",
          total: count,
          verified: verified - 1,
          without_verified: count - verified + 1,
        });
        await db.query("reset role");
        await db.query("delete from auth.mfa_factors where id=$1", [factor]);
        await as(admin);
        await expectDbError(db, query, [org, null], /permission/i);
        await db.query("reset role");
        expect(
          (
            await db.query(
              "select has_function_privilege('anon','public.workspace_employee_mfa_review(uuid,uuid)','execute') anon, has_function_privilege('service_role','public.workspace_employee_mfa_review(uuid,uuid)','execute') service",
            )
          ).rows[0],
        ).toEqual({ anon: false, service: false });
      },
    );
  });
});
