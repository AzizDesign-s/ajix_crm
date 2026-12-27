import { reassignDisposableOperationalWork } from "./restricted-license-fixture";
import { afterAll, describe, expect, it } from "vitest";
import { closePool, expectDbError, orgId, TEST_DATABASE_URL, userId, withSetup } from "./db-helpers";

const url = TEST_DATABASE_URL ? new URL(TEST_DATABASE_URL) : null;
const enabled = Boolean(
  url &&
  ["/ajix_restricted_lifecycle_qa", "/ajix_restricted_lifecycle_owner_qa"].includes(url.pathname) &&
  url.hostname === "127.0.0.1" &&
  !url.search,
);
afterAll(closePool);

describe.skipIf(!enabled)("restricted membership lifecycle isolated rollout", () => {
  it("converts and restores authorized members transactionally without enabling default runtime", async () => {
    const org = await orgId("falcon-interiors"),
      foreign = await orgId("oasis-realty");
    const staff = await userId("admin@ajix.dev"),
      owner = await userId("owner@falcon.dev"),
      sara = await userId("sara@falcon.dev"),
      manager = await userId("manager@falcon.dev");
    let sub = "",
      version = "",
      saraId = "",
      managerId = "",
      ownerId = "";
    await withSetup(
      async (db) => {
        const {
          rows: [contract],
        } = await db.query(
          "select id,package_version_id from subscriptions where organization_id=$1 and status='active'",
          [org],
        );
        sub = contract.id;
        version = contract.package_version_id;
        const membership = async (user: string) =>
          (
            await db.query("select id from organization_memberships where organization_id=$1 and user_id=$2", [
              org,
              user,
            ])
          ).rows[0].id;
        saraId = await membership(sara);
        managerId = await membership(manager);
        ownerId = await membership(owner);
        await db.query(
          "insert into private.package_version_license_terms(package_version_id,license_key,seat_capacity) values($1,'lite',2),($1,'billing',1) on conflict do nothing",
          [version],
        );
      },
      { email: "admin@ajix.dev", aal: "aal2" },
      async (db) => {
        const run = async (q: string, v: unknown[]) => (await db.query(q, v)).rows[0].v;
        const change = "select public.change_restricted_workspace_license($1,$2,$3,$4,$5,$6,$7,$8) v";
        const contract = (await run("select public.review_restricted_license_capacity($1,$2) v", [org, sub])).contract;
        const approvals: Record<string, string> = {};
        for (const kind of ["lite", "billing"]) {
          await run("select public.prepare_restricted_license_capacity($1,$2,$3,null,1,true) v", [sub, version, kind]);
          await run("select public.approve_restricted_license_capacity($1,$2,$3,$4,1,null,$5,true) v", [
            org,
            sub,
            kind,
            version,
            contract,
          ]);
          const state = await run("select public.read_restricted_license_launch_review($1,$2) v", [org, sub]);
          approvals[kind] = state.entries.find((e: { license_key: string }) => e.license_key === kind).approved_at;
          await run("select public.set_restricted_license_launch_review($1,$2,$3,$4,$5,false,true,true) v", [
            org,
            sub,
            version,
            kind,
            approvals[kind],
          ]);
        }
        const actor = async (user: string, aal: string) => {
          await db.query("set local role authenticated");
          await db.query("select set_config('request.jwt.claims',$1,true)", [
            JSON.stringify({ sub: user, role: "authenticated", aal }),
          ]);
        };
        const move = (id: string, from: string, to: string, time?: string, allow = false) =>
          run(change, [org, sub, id, from, to, time ?? null, allow, true]);
        expect(await move(saraId, "full", "lite", approvals.lite)).toBe("launch_disabled");
        expect(await move(ownerId, "full", "billing", approvals.billing)).toBe("protected_member");
        expect(await run(change, [foreign, sub, saraId, "full", "lite", approvals.lite, false, true])).toBe(
          "unavailable",
        );
        await actor(staff, "aal1");
        await expectDbError(db, change, [org, sub, saraId, "full", "lite", approvals.lite, false, true], /permission/i);
        await db.query("reset role");
        await db.query("update private.restricted_license_runtime set enabled=true where singleton");
        await expectDbError(
          db,
          "update organization_memberships set license_key='lite' where id=$1",
          [saraId],
          /supported_license/i,
        );
        await actor(staff, "aal2");
        expect(await move(saraId, "full", "lite", "2000-01-01")).toBe("not_approved");
        await db.query("reset role");
        await db.query(
          "insert into public.activities(organization_id,type,subject,owner_id) values($1,'call','Owned QA task',$2)",
          [org, sara],
        );
        await actor(staff, "aal2");
        expect(await move(saraId, "full", "lite", approvals.lite, true)).toBe("work_reassignment_required");
        await db.query("reset role");
        await reassignDisposableOperationalWork(db, org, sara, owner);
        await reassignDisposableOperationalWork(db, org, manager, owner);
        await actor(staff, "aal2");
        expect(await move(saraId, "full", "lite", approvals.lite, true)).toBe("changed");
        expect(await move(managerId, "full", "lite", approvals.lite)).toBe("over_capacity");
        expect(await move(managerId, "full", "billing", approvals.billing)).toBe("changed");
        await actor(sara, "aal2");
        expect(await run("select public.workspace_lite_assigned_tasks($1) v", [org])).toEqual(expect.any(Array));
        expect((await run("select public.discover_restricted_workspaces() v", []))[0]).toMatchObject({
          organization_id: org,
          license_key: "lite",
          can_update_tasks: true,
        });
        expect(await run("select public.get_workspace_context($1) v", [org])).toMatchObject({ access_level: "none" });
        await expectDbError(db, "select public.workspace_billing_only_summary($1,$2)", [org, sub], /permission/i);
        await actor(manager, "aal2");
        expect(await run("select public.workspace_billing_only_summary($1,$2) v", [org, sub])).toMatchObject({
          subscription_id: sub,
        });
        await expectDbError(db, "select public.workspace_lite_assigned_tasks($1)", [org], /permission/i);
        await db.query("reset role");
        await expectDbError(
          db,
          "update organization_memberships set status='deactivated' where id=$1",
          [managerId],
          /supported_license/i,
        );
        await expectDbError(
          db,
          "insert into public.activities(organization_id,type,subject,owner_id) values($1,'task','QA incompatible',$2)",
          [org, manager],
          /eligible owner/i,
        );
        const ownedTask = (
          await db.query(
            "insert into public.activities(organization_id,type,subject,owner_id) values($1,'task','QA eligible',$2) returning id",
            [org, sara],
          )
        ).rows[0].id;
        await actor(staff, "aal2");
        expect(await move(saraId, "lite", "revoke")).toBe("work_reassignment_required");
        await db.query("reset role");
        await db.query("update public.activities set owner_id=$2 where id=$1", [ownedTask, owner]);
        await db.query("update private.restricted_license_runtime set enabled=false where singleton");
        await actor(sara, "aal2");
        await expectDbError(db, "select public.workspace_lite_assigned_tasks($1)", [org], /permission/i);
        await actor(manager, "aal2");
        expect(await run("select public.discover_restricted_workspaces() v", [])).toEqual([]);
        await actor(staff, "aal2");
        await db.query("reset role");
        const oldFullCap = (await db.query("select user_limit from public.subscriptions where id=$1", [sub])).rows[0]
          .user_limit;
        await db.query(
          "update public.subscriptions s set user_limit=(select count(*) from public.organization_memberships m where m.organization_id=$2 and m.status='active' and m.license_key='full') where s.id=$1",
          [sub, org],
        );
        await actor(staff, "aal2");
        await expectDbError(db, change, [org, sub, saraId, "lite", "full", null, false, true], /seat limit reached/i);
        await db.query("reset role");
        await db.query("update public.subscriptions set user_limit=$2 where id=$1", [sub, oldFullCap]);
        await actor(staff, "aal2");
        expect(await move(saraId, "lite", "full")).toBe("changed");
        expect(await move(managerId, "billing", "revoke")).toBe("revoked");
        await db.query("reset role");
        expect(
          (
            await db.query(
              "select (select count(*) from private.restricted_member_licenses)::int ledger,(select count(*) from private.restricted_membership_change_tickets)::int tickets",
            )
          ).rows[0],
        ).toEqual({ ledger: 0, tickets: 0 });
        expect(
          (await db.query("select status,license_key from organization_memberships where id=$1", [managerId])).rows[0],
        ).toEqual({ status: "deactivated", license_key: "full" });
      },
    );
  });
});
