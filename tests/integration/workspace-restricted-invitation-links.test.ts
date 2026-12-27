import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { closePool, expectDbError, orgId, TEST_DATABASE_URL, userId, withSetup } from "./db-helpers";

const target = TEST_DATABASE_URL ? new URL(TEST_DATABASE_URL) : null;
afterAll(closePool);
describe.skipIf(
  !target ||
    target.hostname !== "127.0.0.1" ||
    target.port !== "55439" ||
    target.pathname !== "/ajix_workspace_class_invite_final_qa" ||
    Boolean(target.search),
)("organization-admin class invitation links", () => {
  it("uses only approved existing-account restricted capacity, verifies issuer and recipient, rejects opposite-class collisions", async () => {
    const org = await orgId("falcon-interiors"),
      foreign = await orgId("oasis-realty");
    const staff = await userId("admin@ajix.dev"),
      admin = await userId("owner@falcon.dev"),
      member = await userId("sara@falcon.dev");
    const foreignAdmin = await userId("owner@oasis.dev");
    const factor = randomUUID(),
      lite = randomUUID(),
      billing = randomUUID(),
      full = randomUUID(),
      platformPerson = randomUUID();
    const mail = (u: string) => u + "@example.test";
    let sub = "",
      version = "",
      role = "",
      adminRole = "";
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
        adminRole = (
          await db.query(
            "select role_id from public.organization_memberships where organization_id=$1 and user_id=$2",
            [org, admin],
          )
        ).rows[0].role_id;
        await db.query(
          "create table if not exists auth.mfa_factors(id uuid primary key,user_id uuid not null,status text not null)",
        );
        await db.query("insert into auth.mfa_factors(id,user_id,status) values($1,$2,'verified')", [factor, admin]);
        for (const id of [lite, billing, full, platformPerson])
          await db.query("insert into auth.users(id,email,email_confirmed_at) values($1,$2,statement_timestamp())", [
            id,
            mail(id),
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
        const issueSql = "select public.workspace_issue_restricted_license_link($1,$2,$3,$4,$5,$6,$7,$8,true) v",
          previewSql = "select public.workspace_preview_restricted_link_issue($1,$2,$3,$4,$5,$6) v",
          metadataSql = "select public.workspace_restricted_link_management_metadata($1) v",
          acceptSql = "select public.accept_restricted_license_link($1) v",
          fullSql = "select public.create_org_invitation($1,$2,$3,null,null) v";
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
          approvals[k] = (
            await run("select public.read_restricted_license_launch_review($1,$2) v", [org, sub])
          ).entries.find((e: { license_key: string }) => e.license_key === k).approved_at;
          await run("select public.set_restricted_license_launch_review($1,$2,$3,$4,$5,false,true,true) v", [
            org,
            sub,
            version,
            k,
            approvals[k],
          ]);
        }
        await expectDbError(db, metadataSql, [org], /permission/i);
        await as(admin);
        const meta = await run(metadataSql, [org]);
        expect(meta).toMatchObject({ subscription: sub, version, runtimeEnabled: false, links: [] });
        expect(await run(previewSql, [org, sub, version, role, "lite", true])).toMatchObject({
          status: "launch_disabled",
        });
        await expectDbError(db, "select public.review_restricted_license_capacity($1,$2)", [org, sub], /permission/i);
        await expectDbError(db, metadataSql, [foreign], /permission/i);
        await as(admin, "aal1");
        await expectDbError(db, metadataSql, [org], /permission/i);
        await as(member);
        await expectDbError(db, metadataSql, [org], /permission/i);
        await as(foreignAdmin);
        await expectDbError(db, metadataSql, [org], /permission/i);
        await db.query("reset role");
        // Deliberate synthetic runtime activation only; production default untouched.
        await db.query("update private.restricted_license_runtime set enabled=true where singleton");
        await as(admin);
        expect(await run(previewSql, [org, sub, version, adminRole, "lite", false])).toMatchObject({
          status: "invalid_role",
        });
        expect(await run(previewSql, [org, sub, version, role, "lite", true])).toMatchObject({
          status: "ready",
          capacity: 1,
          active: 0,
          reserved: 0,
        });
        const issue = (kind: string, id: string, allowed = kind === "lite") =>
          run(issueSql, [org, sub, version, role, kind, approvals[kind], mail(id), allowed]);
        const link = await issue("lite", lite);
        expect(link).toMatchObject({ status: "issued", token: expect.stringMatching(/^rl_[0-9a-f]{64}$/) });
        expect(await issue("lite", platformPerson)).toMatchObject({ status: "over_capacity" });
        expect(await issue("billing", lite, false)).toMatchObject({ status: "existing_access_or_invite" });
        const current = await run(metadataSql, [org]);
        expect(current.links).toHaveLength(1);
        expect(current.links[0]).toMatchObject({ license_key: "lite", state: "pending" });
        expect(JSON.stringify(current)).not.toContain(mail(lite));
        expect(JSON.stringify(current)).not.toContain(link.token);
        await expectDbError(db, fullSql, [org, mail(lite), role], /pending restricted invitation/i);
        expect(
          await run("select public.workspace_preview_bulk_full_invitation($1,$2,null,array[$3]) v", [
            org,
            role,
            mail(lite),
          ]),
        ).toMatchObject({ rows: [{ email: mail(lite), status: "pending" }], can_issue: false });
        await as(full);
        expect(await run(acceptSql, [link.token])).toEqual({ status: "unavailable" });
        await as(lite, "aal1");
        await expectDbError(db, acceptSql, [link.token], /permission/i);
        await db.query("reset role");
        await db.query("delete from auth.mfa_factors where id=$1", [factor]);
        await as(lite);
        expect(await run(acceptSql, [link.token])).toMatchObject({ status: "unavailable" });
        await db.query("reset role");
        expect(
          (
            await db.query(
              "select exists(select 1 from public.organization_memberships where organization_id=$1 and user_id=$2) v",
              [org, lite],
            )
          ).rows[0].v,
        ).toBe(false);
        await db.query("insert into auth.mfa_factors(id,user_id,status) values($1,$2,'verified')", [
          randomUUID(),
          admin,
        ]);
        await as(admin);
        expect(await run(previewSql, [org, sub, version, role, "lite", true])).toMatchObject({
          status: "ready",
          reserved: 0,
        });
        expect(await run(fullSql, [org, mail(lite), role])).toEqual(expect.any(String));
        // Full pending first blocks new restricted links under the same generation lock.
        expect(await run(fullSql, [org, mail(full), role])).toEqual(expect.any(String));
        expect(await issue("lite", full)).toMatchObject({ status: "existing_access_or_invite" });
        const bill = await issue("billing", billing, false);
        expect(bill).toMatchObject({ status: "issued" });
        await as(billing);
        expect(await run(acceptSql, [bill.token])).toMatchObject({
          status: "accepted",
          license_key: "billing",
          organization_id: org,
        });
        expect(await run(acceptSql, [bill.token])).toEqual({ status: "unavailable" });
        await db.query("reset role");
        expect(
          (
            await db.query(
              "select license_key,status from public.organization_memberships where organization_id=$1 and user_id=$2",
              [org, billing],
            )
          ).rows[0],
        ).toEqual({ license_key: "billing", status: "active" });
        expect(
          (
            await db.query(
              "select token_hash,issuer_scope,issuer_factor from private.restricted_license_invites where id=$1",
              [bill.invite_id],
            )
          ).rows[0],
        ).toMatchObject({
          issuer_scope: "workspace",
          issuer_factor: expect.any(String),
          token_hash: expect.not.stringContaining(bill.token),
        });
        await as(staff);
        const platformLink = await run(
          "select public.issue_restricted_license_link($1,$2,$3,$4,'lite',$5,$6,true,true) v",
          [org, sub, version, role, approvals.lite, mail(platformPerson)],
        );
        expect(platformLink).toMatchObject({ status: "issued" });
        const platformMeta = await run("select public.restricted_link_management_metadata($1,$2) v", [org, sub]);
        expect(platformMeta.links.some((x: { id: string }) => x.id === platformLink.invite_id)).toBe(true);
        await as(admin);
        const workspaceMeta = await run(metadataSql, [org]);
        expect(workspaceMeta.links.some((x: { id: string }) => x.id === platformLink.invite_id)).toBe(false);
        expect(
          await run("select public.workspace_revoke_restricted_license_link($1,$2) v", [org, platformLink.invite_id]),
        ).toBe("unavailable");
        await as(staff);
        expect(await run("select public.revoke_restricted_license_link($1,$2) v", [org, platformLink.invite_id])).toBe(
          "revoked",
        );
      },
    );
  });
});
