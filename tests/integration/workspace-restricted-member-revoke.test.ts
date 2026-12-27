import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { closePool, expectDbError, getPool, orgId, TEST_DATABASE_URL, userId, withSetup } from "./db-helpers";

const target = TEST_DATABASE_URL ? new URL(TEST_DATABASE_URL) : null;
afterAll(closePool);
describe.skipIf(
  !target ||
    target.hostname !== "127.0.0.1" ||
    target.port !== "55439" ||
    target.pathname !== "/ajix_workspace_restricted_revoke_final_qa" ||
    Boolean(target.search),
)("workspace restricted member removal", () => {
  it("removes accepted restricted memberships only after current admin proof and work resolution", async () => {
    const org = await orgId("falcon-interiors"),
      other = await orgId("oasis-realty");
    const admin = await userId("owner@falcon.dev"),
      member = await userId("sara@falcon.dev"),
      billing = await userId("omar@oasis.dev");
    const lite = randomUUID(),
      factor = randomUUID(),
      campaign = randomUUID(),
      form = randomUUID(),
      activity = randomUUID();
    let sub = "",
      version = "",
      role = "";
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
        role = (
          await db.query(
            "select role_id from public.organization_memberships where organization_id=$1 and user_id=$2",
            [org, member],
          )
        ).rows[0].role_id;
        await db.query(
          "create table if not exists auth.mfa_factors(id uuid primary key,user_id uuid not null,status text not null)",
        );
        await db.query("insert into auth.mfa_factors(id,user_id,status) values($1,$2,'verified')", [factor, admin]);
        await db.query("insert into auth.users(id,email,email_confirmed_at) values($1,$2,statement_timestamp())", [
          lite,
          lite + "@example.test",
        ]);
        await db.query(
          "insert into private.package_version_license_terms(package_version_id,license_key,seat_capacity) values($1,'lite',1),($1,'billing',1) on conflict do nothing",
          [version],
        );
      },
      { email: "admin@ajix.dev", aal: "aal2" },
      async (db) => {
        const run = async (sql: string, args: unknown[]) => (await db.query(sql, args)).rows[0].v;
        const as = async (id: string, aal = "aal2") => {
          await db.query("set local role authenticated");
          await db.query("select set_config('request.jwt.claims',$1,true)", [
            JSON.stringify({ sub: id, role: "authenticated", aal }),
          ]);
        };
        const approve: Record<string, string> = {};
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
          approve[k] = (
            await run("select public.read_restricted_license_launch_review($1,$2) v", [org, sub])
          ).entries.find((e: { license_key: string }) => e.license_key === k).approved_at;
          await run("select public.set_restricted_license_launch_review($1,$2,$3,$4,$5,false,true,true) v", [
            org,
            sub,
            version,
            k,
            approve[k],
          ]);
        }
        await db.query("reset role");
        await db.query("update private.restricted_license_runtime set enabled=true where singleton");
        await as(admin);
        const issue = async (k: string, email: string, edit: boolean) =>
          run("select public.workspace_issue_restricted_license_link($1,$2,$3,$4,$5,$6,$7,$8,true) v", [
            org,
            sub,
            version,
            role,
            k,
            approve[k],
            email,
            edit,
          ]);
        const liteLink = await issue("lite", lite + "@example.test", true);
        const billLink = await issue("billing", "omar@oasis.dev", false);
        expect(liteLink).toMatchObject({ status: "issued" });
        expect(billLink).toMatchObject({ status: "issued" });
        await as(lite);
        expect(await run("select public.accept_restricted_license_link($1) v", [liteLink.token])).toMatchObject({
          status: "accepted",
        });
        await as(billing);
        expect(await run("select public.accept_restricted_license_link($1) v", [billLink.token])).toMatchObject({
          status: "accepted",
        });
        await db.query("reset role");
        const liteId = (
          await db.query("select id from public.organization_memberships where organization_id=$1 and user_id=$2", [
            org,
            lite,
          ])
        ).rows[0].id;
        const billId = (
          await db.query("select id from public.organization_memberships where organization_id=$1 and user_id=$2", [
            org,
            billing,
          ])
        ).rows[0].id;
        const otherBefore = (
          await db.query(
            "select id,status,license_key from public.organization_memberships where organization_id=$1 and user_id=$2",
            [other, billing],
          )
        ).rows[0];
        await db.query(
          "insert into public.activities(id,organization_id,owner_id,type,subject) values($1,$2,$3,'task','Synthetic current work')",
          [activity, org, lite],
        );
        await db.query(
          "insert into public.campaigns(id,organization_id,owner_id,name,status) values($1,$2,$3,'Synthetic active campaign','active')",
          [campaign, org, billing],
        );
        await db.query(
          "insert into public.web_forms(id,organization_id,default_owner_id,name,is_active) values($1,$2,$3,'Synthetic intake',true)",
          [form, org, billing],
        );
        await db.query("update private.restricted_license_runtime set enabled=false where singleton");
        const preview = "select public.workspace_preview_restricted_member_revoke($1,$2,$3) v",
          revoke = "select public.workspace_revoke_restricted_member($1,$2,$3,$4) v";
        await as(member);
        await expectDbError(db, revoke, [org, liteId, "lite", true], /permission/i);
        await as(admin, "aal1");
        await expectDbError(db, revoke, [org, liteId, "lite", true], /permission/i);
        await as(admin);
        await expectDbError(db, revoke, [other, billId, "billing", true], /permission/i);
        expect(await run(revoke, [org, liteId, "billing", true])).toBe("conflict");
        expect(await run(revoke, [org, liteId, "lite", false])).toBe("unavailable");
        expect(await run(preview, [org, liteId, "lite"])).toBe("work_reassignment_required");
        expect(await run(revoke, [org, liteId, "lite", true])).toBe("work_reassignment_required");
        expect(await run(revoke, [org, billId, "billing", true])).toBe("work_reassignment_required");
        await db.query("reset role");
        await db.query("update public.activities set owner_id=$1 where id=$2", [admin, activity]);
        await db.query("update public.campaigns set status='completed' where id=$1", [campaign]);
        await as(admin);
        expect(await run(revoke, [org, billId, "billing", true])).toBe("work_reassignment_required");
        await db.query("reset role");
        await db.query("update public.web_forms set is_active=false where id=$1", [form]);
        await db.query("delete from auth.mfa_factors where id=$1", [factor]);
        await as(admin);
        await expectDbError(db, revoke, [org, liteId, "lite", true], /permission/i);
        await db.query("reset role");
        await db.query("insert into auth.mfa_factors(id,user_id,status) values($1,$2,'verified')", [factor, admin]);
        const approvedBefore = (
          await db.query(
            "select * from private.subscription_restricted_capacity_approvals where subscription_id=$1 order by license_key",
            [sub],
          )
        ).rows;
        await as(admin);
        expect(await run(preview, [org, liteId, "lite"])).toBe("ready");
        expect(await run(revoke, [org, liteId, "lite", true])).toBe("revoked");
        expect(await run(revoke, [org, billId, "billing", true])).toBe("revoked");
        expect(await run(revoke, [org, billId, "billing", true])).toBe("conflict");
        await db.query("reset role");
        expect(
          (
            await db.query("select status,license_key from public.organization_memberships where id in ($1,$2)", [
              liteId,
              billId,
            ])
          ).rows,
        ).toEqual([
          { status: "deactivated", license_key: "full" },
          { status: "deactivated", license_key: "full" },
        ]);
        expect(
          (
            await db.query(
              "select id,status,license_key from public.organization_memberships where organization_id=$1 and user_id=$2",
              [other, billing],
            )
          ).rows[0],
        ).toEqual(otherBefore);
        expect(
          (
            await db.query(
              "select count(*)::int n from private.restricted_member_licenses where membership_id in ($1,$2)",
              [liteId, billId],
            )
          ).rows[0].n,
        ).toBe(0);
        expect(
          (
            await db.query(
              "select count(*)::int n from private.workspace_lite_assignment_grants where membership_id=$1",
              [liteId],
            )
          ).rows[0].n,
        ).toBe(0);
        expect(
          (
            await db.query(
              "select count(*)::int n from private.workspace_billing_reader_grants where membership_id=$1",
              [billId],
            )
          ).rows[0].n,
        ).toBe(0);
        expect(
          (
            await db.query(
              "select * from private.subscription_restricted_capacity_approvals where subscription_id=$1 order by license_key",
              [sub],
            )
          ).rows,
        ).toEqual(approvedBefore);
        expect(
          (await db.query("select owner_id,status from public.campaigns where id=$1", [campaign])).rows[0],
        ).toEqual({ owner_id: billing, status: "completed" });
        await expectDbError(db, "update public.campaigns set status='active' where id=$1", [campaign], /deactivated/i);
        await expectDbError(db, "update public.web_forms set is_active=true where id=$1", [form], /deactivated/i);
        await expectDbError(
          db,
          "insert into public.campaigns(organization_id,owner_id,name) values($1,$2,'Synthetic blocked')",
          [org, lite],
          /deactivated/i,
        );
        await as(lite);
        expect(JSON.stringify(await run("select public.discover_restricted_workspaces() v", []))).not.toContain(org);
        await as(billing);
        expect(JSON.stringify(await run("select public.discover_restricted_workspaces() v", []))).not.toContain(org);
        await db.query("reset role");
        expect(
          (
            await db.query(
              "select count(*)::int n from public.audit_logs where organization_id=$1 and action='workspace.restricted_membership_revoked' and entity_id in ($2,$3)",
              [org, liteId, billId],
            )
          ).rows[0].n,
        ).toBe(2);
      },
    );
  });
  it("coordinates new work and leadership with the durable owner fence across two rollback sessions", async () => {
    const org = await orgId("falcon-interiors"),
      user = await userId("sara@falcon.dev");
    const a = await getPool().connect(),
      b = await getPool().connect();
    try {
      await a.query("begin");
      await b.query("begin");
      await b.query("set local lock_timeout='400ms'");
      const member = (
        await b.query("select id from public.organization_memberships where organization_id=$1 and user_id=$2", [
          org,
          user,
        ])
      ).rows[0].id;
      await a.query("select private.fence_restricted_owner_work($1,$2)", [org, user]);
      await expectDbError(
        b,
        "insert into public.campaigns(organization_id,owner_id,name) values($1,$2,'Synthetic fenced campaign')",
        [org, user],
        /lock timeout/i,
      );
      await expectDbError(
        b,
        "insert into public.departments(organization_id,head_membership_id,name) values($1,$2,'Synthetic fenced department')",
        [org, member],
        /lock timeout/i,
      );
      await a.query("rollback");
      expect(
        (
          await b.query(
            "insert into public.campaigns(organization_id,owner_id,name) values($1,$2,'Synthetic fenced campaign') returning id",
            [org, user],
          )
        ).rowCount,
      ).toBe(1);
      expect(
        (
          await b.query(
            "insert into public.departments(organization_id,head_membership_id,name) values($1,$2,'Synthetic fenced department') returning id",
            [org, member],
          )
        ).rowCount,
      ).toBe(1);
    } finally {
      await a.query("rollback");
      await b.query("rollback");
      a.release();
      b.release();
    }
  });
});
