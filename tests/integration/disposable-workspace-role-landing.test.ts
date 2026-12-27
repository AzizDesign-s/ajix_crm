import { afterAll, describe, expect, it } from "vitest";
import { closePool, expectDbError, orgId, TEST_DATABASE_URL, userId, withSetup } from "./db-helpers";
import { reassignDisposableOperationalWork } from "./restricted-license-fixture";

const url = TEST_DATABASE_URL ? new URL(TEST_DATABASE_URL) : null;
const isolated = Boolean(url && ["127.0.0.1", "localhost", "[::1]"].includes(url.hostname) && !url.search);
afterAll(closePool);

describe.skipIf(!isolated)("role-safe workspace landing routes", () => {
  it("keeps authorized dashboards, isolates account settings and reauthorizes a stored destination after module/permission revocation", async () => {
    const org = await orgId("falcon-interiors"),
      foreign = await orgId("oasis-realty");
    const manager = await userId("manager@falcon.dev"),
      owner = await userId("owner@falcon.dev");
    let role: string;
    await withSetup(
      async (db) => {
        role = (
          await db.query(
            "insert into organization_roles(organization_id,key,name,rank) values($1,'qa_landing_role','QA landing only',1) returning id",
            [org],
          )
        ).rows[0].id;
        await db.query("update organization_memberships set role_id=$3 where organization_id=$1 and user_id=$2", [
          org,
          manager,
          role,
        ]);
        for (const [permission, scope] of [
          ["marketing.read", "all"],
          ["activities.read", "own"],
          ["quotations.read", "own"],
          ["reports.read", "all"],
        ]) {
          await db.query(
            "insert into role_permissions(organization_id,role_id,permission_key,scope) values($1,$2,$3,$4)",
            [org, role, permission, scope],
          );
        }
      },
      { email: "owner@falcon.dev", aal: "aal2" },
      async (db) => {
        const sql = "select public.workspace_landing_preference($1,$2,$3) d";
        const preference = async (op = "read", route: string | null = null, workspace = org) =>
          (await db.query(sql, [workspace, op, route])).rows[0].d;
        const actor = async (id: string) => {
          await db.query("set local role authenticated");
          await db.query("select set_config('request.jwt.claims',$1,true)", [
            JSON.stringify({ sub: id, role: "authenticated", aal: "aal2" }),
          ]);
        };
        expect(await preference()).toBe("dashboard");
        expect(await preference("save", "marketing")).toBe("marketing");
        expect(await preference()).toBe("marketing");
        await actor(manager);
        expect(await preference()).toBe("marketing");
        await expectDbError(db, sql, [org, "save", "dashboard"], /permission/i);
        await expectDbError(db, sql, [org, "save", "//other.invalid"], /invalid/i);
        await expectDbError(db, sql, [foreign, "save", "profile"], /permission/i);
        const dashboard = (await db.query("select public.crm_dashboard($1,now()-interval '30 days',now()) d", [org]))
          .rows[0].d;
        expect(dashboard).toBeNull();
        expect(await preference("save", "marketing")).toBe("marketing");
        await db.query("reset role");
        await db.query(
          "update organization_module_activations set is_active=false where organization_id=$1 and module_key='marketing'",
          [org],
        );
        await actor(manager);
        expect(await preference()).toBe("my_day");
        await expectDbError(db, sql, [org, "save", "marketing"], /permission/i);
        expect(await preference("save", "quotations")).toBe("quotations");
        expect(await preference()).toBe("quotations");
        await db.query("reset role");
        await db.query("delete from role_permissions where role_id=$1 and permission_key='quotations.read'", [role]);
        await db.query(
          "insert into role_permissions(organization_id,role_id,permission_key,scope) values($1,$2,'audit.read','all')",
          [org, role],
        );
        await actor(manager);
        expect(await preference()).toBe("audit");
        await expectDbError(db, sql, [org, "save", "quotations"], /permission/i);
        expect(await preference("save", "audit")).toBe("audit");
        await db.query("reset role");
        await db.query("delete from role_permissions where role_id=$1", [role]);
        await actor(manager);
        expect(await preference()).toBe("profile");
        expect(await preference("save", "profile")).toBe("profile");
        await db.query("reset role");
        await db.query(
          "insert into role_permissions(organization_id,role_id,permission_key,scope) values($1,$2,'dashboard.read','all')",
          [org, role],
        );
        await actor(manager);
        expect(await preference()).toBe("profile");
        expect(await preference("save", "dashboard")).toBe("dashboard");
        await actor(owner);
        expect(await preference()).toBe("dashboard");
        await db.query("set local role anon");
        await expectDbError(db, sql, [org, "read", null], /permission/i);
      },
    );
  });
});

// Exercise real commercial transitions only on this specifically named disposable clone, rolled back.
describe.skipIf(!isolated || url?.pathname !== "/ajix_workspace_landing_12420_qa")(
  "restricted role landing exclusion",
  () => {
    it("denies valid Lite and Billing-only members from Full landing preferences without changing their restricted entry", async () => {
      const org = await orgId("falcon-interiors"),
        owner = await userId("owner@falcon.dev"),
        lite = await userId("sara@falcon.dev"),
        billing = await userId("manager@falcon.dev");
      let sub: string, version: string, liteId: string, billingId: string;
      await withSetup(
        async (db) => {
          const contract = (
            await db.query(
              "select id,package_version_id from subscriptions where organization_id=$1 and status='active'",
              [org],
            )
          ).rows[0];
          sub = contract.id;
          version = contract.package_version_id;
          const member = async (user: string) =>
            (
              await db.query("select id from organization_memberships where organization_id=$1 and user_id=$2", [
                org,
                user,
              ])
            ).rows[0].id;
          liteId = await member(lite);
          billingId = await member(billing);
          await db.query(
            "insert into private.package_version_license_terms(package_version_id,license_key,seat_capacity) values($1,'lite',2),($1,'billing',1) on conflict do nothing",
            [version],
          );
          await reassignDisposableOperationalWork(db, org, lite, owner);
          await reassignDisposableOperationalWork(db, org, billing, owner);
          await db.query("update private.restricted_license_runtime set enabled=true where singleton");
        },
        { email: "admin@ajix.dev", aal: "aal2" },
        async (db) => {
          const run = async (q: string, values: unknown[]) => (await db.query(q, values)).rows[0].v;
          const approvals: Record<string, string> = {};
          const contract = (await run("select public.review_restricted_license_capacity($1,$2) v", [org, sub]))
            .contract;
          for (const kind of ["lite", "billing"]) {
            await run("select public.prepare_restricted_license_capacity($1,$2,$3,null,1,true) v", [
              sub,
              version,
              kind,
            ]);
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
          const change = "select public.change_restricted_workspace_license($1,$2,$3,$4,$5,$6,$7,$8) v";
          expect(await run(change, [org, sub, liteId, "full", "lite", approvals.lite, true, true])).toBe("changed");
          expect(await run(change, [org, sub, billingId, "full", "billing", approvals.billing, false, true])).toBe(
            "changed",
          );
          for (const [who, license] of [
            [lite, "lite"],
            [billing, "billing"],
          ]) {
            await db.query("select set_config('request.jwt.claims',$1,true)", [
              JSON.stringify({ sub: who, role: "authenticated", aal: "aal2" }),
            ]);
            const discovery = await run("select public.discover_restricted_workspaces() v", []);
            expect(discovery).toEqual(
              expect.arrayContaining([expect.objectContaining({ organization_id: org, license_key: license })]),
            );
            expect(await run("select public.get_workspace_context($1) v", [org])).toMatchObject({
              access_level: "none",
            });
            await expectDbError(db, "select public.workspace_landing_preference($1,'read',null)", [org], /permission/i);
            await expectDbError(
              db,
              "select public.workspace_landing_preference($1,'save','profile')",
              [org],
              /permission/i,
            );
          }
        },
      );
    });
  },
);
