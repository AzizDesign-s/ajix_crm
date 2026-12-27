import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { closePool, expectDbError, orgId, TEST_DATABASE_URL, userId, withSetup } from "./db-helpers";

const url = TEST_DATABASE_URL ? new URL(TEST_DATABASE_URL) : null;
const enabled = Boolean(
  url && url.pathname === "/ajix_member_preview_qa" && url.hostname === "127.0.0.1" && !url.search,
);
afterAll(closePool);

describe.skipIf(!enabled)("restricted member conversion read-only UI preview", () => {
  it("returns only eligible names and current refusal states scoped to tenant and platform AAL2", async () => {
    const org = await orgId("falcon-interiors"),
      other = await orgId("oasis-realty");
    const staff = await userId("admin@ajix.dev"),
      owner = await userId("owner@falcon.dev"),
      member = await userId("sara@falcon.dev");
    const syntheticUser = randomUUID(),
      syntheticMember = randomUUID();
    let sub = "",
      version = "",
      ownerMember = "",
      memberId = "";
    await withSetup(
      async (db) => {
        const {
          rows: [s],
        } = await db.query(
          "select id,package_version_id from subscriptions where organization_id=$1 and status='active'",
          [org],
        );
        sub = s.id;
        version = s.package_version_id;
        ownerMember = (
          await db.query("select id from organization_memberships where organization_id=$1 and user_id=$2", [
            org,
            owner,
          ])
        ).rows[0].id;
        memberId = (
          await db.query("select id from organization_memberships where organization_id=$1 and user_id=$2", [
            org,
            member,
          ])
        ).rows[0].id;
        await db.query("insert into auth.users(id,email) values($1,$2)", [
          syntheticUser,
          syntheticUser + "@example.test",
        ]);
        await db.query(
          "insert into public.organization_memberships(id,organization_id,user_id,role_id,status) select $1,$2,$3,role_id,'active' from public.organization_memberships where id=$4",
          [syntheticMember, org, syntheticUser, memberId],
        );
        await db.query(
          "insert into private.package_version_license_terms(package_version_id,license_key,seat_capacity) values($1,'lite',1) on conflict do nothing",
          [version],
        );
      },
      { email: "admin@ajix.dev", aal: "aal2" },
      async (db) => {
        const run = async (q: string, v: unknown[]) => (await db.query(q, v)).rows[0].v;
        const list = "select public.list_restricted_member_choices($1,$2,$3) v";
        const preview = "select public.preview_restricted_member_change($1,$2,$3,$4,$5,$6) v";
        const choices = await run(list, [org, sub, null]);
        expect(choices.some((m: { id: string }) => m.id === memberId)).toBe(true);
        expect(choices.some((m: { id: string }) => m.id === ownerMember)).toBe(false);
        expect(Object.keys(choices[0]).sort()).toEqual(["id", "license_key", "name"]);
        expect(await run(list, [other, sub, null])).toBeNull();
        expect(await run(preview, [other, sub, memberId, "full", "lite", false])).toEqual({ status: "unavailable" });
        expect(await run(preview, [org, sub, ownerMember, "full", "lite", false])).toEqual({
          status: "protected_member",
        });
        expect(await run(preview, [org, sub, memberId, "lite", "full", false])).toEqual({ status: "conflict" });
        expect(await run(preview, [org, sub, memberId, "full", "lite", false])).toEqual({ status: "launch_disabled" });
        await db.query("reset role");
        await db.query("update private.restricted_license_runtime set enabled=true where singleton");
        await db.query("set local role authenticated");
        expect(await run(preview, [org, sub, memberId, "full", "lite", false])).toEqual({ status: "not_approved" });
        const contract = (await run("select public.review_restricted_license_capacity($1,$2) v", [org, sub])).contract;
        await run("select public.prepare_restricted_license_capacity($1,$2,'lite',null,1,true) v", [sub, version]);
        await run("select public.approve_restricted_license_capacity($1,$2,'lite',$3,1,null,$4,true) v", [
          org,
          sub,
          version,
          contract,
        ]);
        const summary = await run("select public.read_restricted_license_launch_review($1,$2) v", [org, sub]);
        const approval = summary.entries.find((e: { license_key: string }) => e.license_key === "lite").approved_at;
        await run("select public.set_restricted_license_launch_review($1,$2,$3,'lite',$4,false,true,true) v", [
          org,
          sub,
          version,
          approval,
        ]);
        await db.query("reset role");
        await db.query(
          "insert into public.activities(organization_id,type,subject,owner_id) values($1,'call','Synthetic owned work',$2)",
          [org, member],
        );
        await db.query("set local role authenticated");
        expect(await run(preview, [org, sub, memberId, "full", "lite", true])).toEqual({
          status: "work_reassignment_required",
        });
        expect(await run(preview, [org, sub, syntheticMember, "full", "lite", true])).toEqual({
          status: "ready",
          approval,
        });
        expect(
          await run("select public.change_restricted_workspace_license($1,$2,$3,'full','lite',$4,true,true) v", [
            org,
            sub,
            syntheticMember,
            approval,
          ]),
        ).toBe("changed");
        expect(await run(preview, [org, sub, memberId, "full", "lite", true])).toEqual({ status: "over_capacity" });
        expect(await run(preview, [org, sub, syntheticMember, "lite", "full", false])).toEqual({
          status: "ready",
          approval: null,
        });
        await db.query("select set_config('request.jwt.claims',$1,true)", [
          JSON.stringify({ sub: staff, aal: "aal1", role: "authenticated" }),
        ]);
        await expectDbError(db, list, [org, sub, null], /permission/i);
        await expectDbError(db, preview, [org, sub, memberId, "full", "lite", false], /permission/i);
        await db.query("reset role");
        expect(
          (await db.query("select license_key from organization_memberships where id=$1", [memberId])).rows[0],
        ).toEqual({ license_key: "full" });
      },
    );
  });
});
