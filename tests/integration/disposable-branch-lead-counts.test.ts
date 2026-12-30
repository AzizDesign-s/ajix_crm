import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { closePool, expectDbError, orgId, TEST_DATABASE_URL, userId, withSetup } from "./db-helpers";
const url = TEST_DATABASE_URL ? new URL(TEST_DATABASE_URL) : null;
afterAll(closePool);
describe.skipIf(!url || !["127.0.0.1", "localhost", "[::1]"].includes(url.hostname) || Boolean(url.search))(
  "explicit branch Lead counts",
  () => {
    it("counts only active in-scope leads and distinguishes unassigned without disclosing records", async () => {
      const org = await orgId("falcon-interiors"),
        other = await orgId("oasis-realty"),
        actor = await userId("manager@falcon.dev"),
        peer = await userId("sara@falcon.dev"),
        outside = await userId("rahul@falcon.dev");
      const branch = randomUUID(),
        empty = randomUUID(),
        foreign = randomUUID();
      let role: string;
      let unassigned: number;
      await withSetup(
        async (db) => {
          role = (
            await db.query("select role_id from organization_memberships where organization_id=$1 and user_id=$2", [
              org,
              actor,
            ])
          ).rows[0].role_id;
          for (const key of ["leads.read", "team.read"])
            await db.query(
              "insert into role_permissions(organization_id,role_id,permission_key,scope) values($1,$2,$3,'own') on conflict(role_id,permission_key) do update set scope='own'",
              [org, role, key],
            );
          await db.query(
            "insert into workspace_branches(id,organization_id,code,name,timezone) values($1,$2,'QA_COUNTS','A QA counting branch','UTC'),($3,$2,'QA_ZERO','B QA empty branch','UTC'),($4,$5,'QA_FOREIGN','QA foreign branch','UTC')",
            [branch, org, empty, foreign, other],
          );
          const team = (await db.query("select id from teams where organization_id=$1 limit 1", [org])).rows[0].id;
          await db.query(
            "update organization_memberships set team_id=case when user_id=$3 then null else $2::uuid end,branch_id=$6 where organization_id=$1 and user_id in ($3,$4,$5)",
            [org, team, outside, actor, peer, branch],
          );
          const status = (
            await db.query(
              "select id from lead_statuses where organization_id=$1 and category='open' and is_active limit 1",
              [org],
            )
          ).rows[0].id;
          unassigned = (
            await db.query(
              "select count(*)::int n from leads l left join private.workspace_lead_branches b on b.organization_id=l.organization_id and b.lead_id=l.id where l.organization_id=$1 and l.owner_id=$2 and l.deleted_at is null and l.archived_at is null and l.converted_at is null and b.branch_id is null",
              [org, actor],
            )
          ).rows[0].n;
          for (const [kind, owner] of [
            ["own", actor],
            ["team", peer],
            ["other", outside],
            ["deleted", actor],
            ["archived", actor],
            ["converted", actor],
            ["unassigned", actor],
          ]) {
            const id = randomUUID();
            await db.query(
              "insert into leads(id,organization_id,owner_id,status_id,first_name,deleted_at) values($1,$2,$3,$4,'Synthetic only',case when $5='deleted' then now() end)",
              [id, org, owner, status, kind],
            );
            if (kind === "archived" || kind === "converted") {
              const ownerUser = await userId("owner@falcon.dev");
              await db.query("set local role authenticated");
              await db.query("select set_config('request.jwt.claims',$1,true)", [
                JSON.stringify({ sub: ownerUser, role: "authenticated", aal: "aal1" }),
              ]);
              if (kind === "archived")
                await db.query(
                  "select public.set_workspace_lead_archive($1,$2,(public.workspace_lead_archive_state($1,$2)->>'revision')::timestamptz,true)",
                  [org, id],
                );
              else
                await db.query("select public.convert_lead($1,$2)", [
                  id,
                  JSON.stringify({ contact_mode: "new", company_mode: "none", create_deal: false }),
                ]);
              await db.query("reset role");
              await db.query("select set_config('request.jwt.claims','{}',true)");
            }
            if (kind !== "unassigned")
              await db.query(
                "insert into private.workspace_lead_branches(organization_id,lead_id,branch_id) values($1,$2,$3)",
                [org, id, branch],
              );
          }
        },
        { email: "manager@falcon.dev" },
        async (db) => {
          const rpc = "select public.workspace_branch_lead_counts($1,$2) d";
          const call = async (id: string | null = null, workspace = org) =>
            (await db.query(rpc, [workspace, id])).rows[0].d;
          expect(await call(branch)).toEqual({
            scope: "own",
            branches: [{ branchId: branch, activeLeads: 1, ownerLeads: unassigned + 1 }],
            unassigned: null,
            withoutAny: null,
            hasMore: false,
          });
          expect(await call(empty)).toMatchObject({ branches: [{ branchId: empty, activeLeads: 0 }] });
          expect(await call()).toMatchObject({ unassigned: unassigned + 1, withoutAny: 0 });
          expect(await call(foreign)).toBeNull();
          expect(await call(foreign, other)).toBeNull();
          await db.query("reset role");
          await db.query(
            "update role_permissions set scope='team' where organization_id=$1 and role_id=$2 and permission_key='leads.read'",
            [org, role],
          );
          await db.query("set local role authenticated");
          expect(await call(branch)).toMatchObject({ scope: "team", branches: [{ branchId: branch, activeLeads: 2 }] });
          await db.query("reset role");
          await db.query(
            "update role_permissions set scope='all' where organization_id=$1 and role_id=$2 and permission_key='leads.read'",
            [org, role],
          );
          await db.query(
            "insert into workspace_branches(organization_id,code,name,timezone) select $1,'QA_Q'||g,'ZZ QA Branch '||g,'UTC' from generate_series(1,102) g",
            [org],
          );
          await db.query("set local role authenticated");
          expect(await call(branch)).toMatchObject({ scope: "all", branches: [{ branchId: branch, activeLeads: 3 }] });
          const list = await call();
          expect(list.branches).toHaveLength(100);
          expect(list.hasMore).toBe(true);
          await db.query("reset role");
          await db.query(
            "insert into field_permissions(organization_id,role_id,entity,field,access) values($1,$2,'lead','branch_id','hidden') on conflict(role_id,entity,field) do update set access='hidden'",
            [org, role],
          );
          await db.query("set local role authenticated");
          expect(await call(branch)).toBeNull();
          await db.query("reset role");
          await db.query(
            "delete from field_permissions where organization_id=$1 and role_id=$2 and entity='lead' and field='branch_id'",
            [org, role],
          );
          await db.query(
            "delete from role_permissions where organization_id=$1 and role_id=$2 and permission_key='team.read'",
            [org, role],
          );
          await db.query("set local role authenticated");
          expect(await call(branch)).toBeNull();
          await db.query("set local role anon");
          await expectDbError(db, rpc, [org, branch], /permission/i);
        },
      );
    });
  },
);
