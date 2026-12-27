import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { closePool, expectDbError, orgId, TEST_DATABASE_URL, userId, withSetup } from "./db-helpers";
const url = TEST_DATABASE_URL ? new URL(TEST_DATABASE_URL) : null;
afterAll(closePool);
describe.skipIf(!url || !["127.0.0.1", "localhost", "[::1]"].includes(url.hostname) || Boolean(url.search))(
  "branch membership aggregate",
  () => {
    it("counts exact branches through team scopes without manager or cross-tenant exposure", async () => {
      const org = await orgId("falcon-interiors"),
        other = await orgId("oasis-realty"),
        actor = await userId("manager@falcon.dev"),
        peer = await userId("sara@falcon.dev"),
        outside = await userId("rahul@falcon.dev");
      const branch = randomUUID(),
        empty = randomUUID(),
        archived = randomUUID(),
        foreign = randomUUID();
      let role: string;
      await withSetup(
        async (db) => {
          role = (
            await db.query("select role_id from organization_memberships where organization_id=$1 and user_id=$2", [
              org,
              actor,
            ])
          ).rows[0].role_id;
          await db.query(
            "insert into role_permissions(organization_id,role_id,permission_key,scope) values($1,$2,'team.read','own') on conflict(role_id,permission_key) do update set scope='own'",
            [org, role],
          );
          await db.query(
            "insert into workspace_branches(id,organization_id,code,name,timezone,manager_user_id,archived_at) values($1,$2,'QA_ONE','A QA branch','UTC',$3,null),($4,$2,'QA_EMPTY','B QA branch','UTC',null,null),($5,$2,'QA_ARCH','C QA archived','UTC',null,now()),($6,$7,'QA_OTHER','Foreign QA branch','UTC',null,null)",
            [branch, org, actor, empty, archived, foreign, other],
          );
          const team = (await db.query("select id from teams where organization_id=$1 limit 1", [org])).rows[0].id;
          await db.query(
            "update organization_memberships set branch_id=$2,team_id=case when user_id=$5 then null else $3::uuid end where organization_id=$1 and user_id in ($4,$5,$6)",
            [org, branch, team, actor, outside, peer],
          );
        },
        { email: "manager@falcon.dev" },
        async (db) => {
          const rpc = "select public.workspace_branch_membership_summary($1,$2) d";
          const call = async (id: string | null = null, scope = org) => (await db.query(rpc, [scope, id])).rows[0].d;
          expect(await call(branch)).toEqual({
            scope: "own",
            branches: [{ branchId: branch, activeMembers: 1 }],
            unassigned: null,
            hasMore: false,
          });
          expect(await call(empty)).toEqual({
            scope: "own",
            branches: [{ branchId: empty, activeMembers: 0 }],
            unassigned: null,
            hasMore: false,
          });
          expect(await call(archived)).toEqual({
            scope: "own",
            branches: [{ branchId: archived, activeMembers: 0 }],
            unassigned: null,
            hasMore: false,
          });
          expect(await call(foreign)).toBeNull();
          await expectDbError(db, rpc, [other, foreign], /permission/i);
          await db.query("reset role");
          await db.query(
            "update role_permissions set scope='team' where organization_id=$1 and role_id=$2 and permission_key='team.read'",
            [org, role],
          );
          await db.query("set local role authenticated");
          expect(await call(branch)).toMatchObject({
            scope: "team",
            branches: [{ branchId: branch, activeMembers: 2 }],
          });
          await db.query("reset role");
          await db.query(
            "update role_permissions set scope='all' where organization_id=$1 and role_id=$2 and permission_key='team.read'",
            [org, role],
          );
          const unassigned = (
            await db.query(
              "select count(*)::int n from organization_memberships where organization_id=$1 and status='active' and branch_id is null",
              [org],
            )
          ).rows[0].n;
          await db.query(
            "insert into workspace_branches(organization_id,code,name,timezone) select $1,'QA_X'||g,'ZZ QA Branch '||g,'UTC' from generate_series(1,102) g",
            [org],
          );
          await db.query("set local role authenticated");
          expect(await call(branch)).toMatchObject({
            scope: "all",
            branches: [{ branchId: branch, activeMembers: 3 }],
          });
          const all = await call();
          expect(all.hasMore).toBe(true);
          expect(all.branches).toHaveLength(100);
          expect(all.unassigned).toBe(unassigned);
          await db.query("reset role");
          await db.query(
            "delete from role_permissions where organization_id=$1 and role_id=$2 and permission_key='team.read'",
            [org, role],
          );
          await db.query("set local role authenticated");
          await expectDbError(db, rpc, [org, branch], /permission/i);
          await db.query("set local role anon");
          await expectDbError(db, rpc, [org, branch], /permission/i);
        },
      );
    });
  },
);
