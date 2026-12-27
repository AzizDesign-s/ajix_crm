import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { closePool, expectDbError, orgId, TEST_DATABASE_URL, userId, withSetup } from "./db-helpers";

const url = TEST_DATABASE_URL ? new URL(TEST_DATABASE_URL) : null;
afterAll(closePool);
describe.skipIf(!url || !["127.0.0.1", "localhost", "[::1]"].includes(url.hostname) || Boolean(url.search))(
  "explicit Lead branch association",
  () => {
    it("keeps membership and ownership unrelated, validates active tenant branch and rejects stale or unauthorized changes", async () => {
      const org = await orgId("falcon-interiors"),
        other = await orgId("oasis-realty"),
        actor = await userId("manager@falcon.dev"),
        peer = await userId("owner@falcon.dev");
      const branch = randomUUID(),
        archived = randomUUID(),
        foreign = randomUUID(),
        own = randomUUID(),
        otherLead = randomUUID(),
        closed = randomUUID();
      let role: string;
      await withSetup(
        async (db) => {
          role = (
            await db.query("select role_id from organization_memberships where organization_id=$1 and user_id=$2", [
              org,
              actor,
            ])
          ).rows[0].role_id;
          for (const key of ["leads.read", "leads.update", "team.read"])
            await db.query(
              "insert into role_permissions(organization_id,role_id,permission_key,scope) values($1,$2,$3,'own') on conflict(role_id,permission_key) do update set scope='own'",
              [org, role, key],
            );
          await db.query(
            "insert into workspace_branches(id,organization_id,code,name,timezone,archived_at) values($1,$2,'QA_LINK','QA active','UTC',null),($3,$2,'QA_OLD','QA archive','UTC',now()),($4,$5,'QA_OTHER','QA foreign','UTC',null)",
            [branch, org, archived, foreign, other],
          );
          await db.query("update organization_memberships set branch_id=null where organization_id=$1 and user_id=$2", [
            org,
            actor,
          ]);
          const status = (
            await db.query(
              "select id from lead_statuses where organization_id=$1 and category='open' and is_active limit 1",
              [org],
            )
          ).rows[0].id;
          await db.query(
            "insert into leads(id,organization_id,owner_id,first_name,status_id) values($1,$2,$3,'QA own',$7),($4,$2,$5,'QA peer',$7),($6,$2,$3,'QA historical',$7)",
            [own, org, actor, otherLead, peer, closed, status],
          );
          await db.query("set local role authenticated");
          await db.query("select set_config('request.jwt.claims',$1,true)", [
            JSON.stringify({ sub: peer, role: "authenticated", aal: "aal1" }),
          ]);
          await db.query(
            "select public.set_workspace_lead_archive($1,$2,(public.workspace_lead_archive_state($1,$2)->>'revision')::timestamptz,true)",
            [org, closed],
          );
          await db.query("reset role");
        },
        { email: "manager@falcon.dev" },
        async (db) => {
          const read = "select public.workspace_lead_branch($1,$2) d";
          const write = "select public.set_workspace_lead_branch($1,$2,$3,$4) d";
          const get = async (id = own, workspace = org) => (await db.query(read, [workspace, id])).rows[0].d;
          const set = async (revision: number, target: string | null) =>
            (await db.query(write, [org, own, revision, target])).rows[0].d;
          expect(await get()).toMatchObject({
            current: null,
            revision: 0,
            canEdit: true,
            choices: expect.arrayContaining([{ id: branch, name: "QA active", code: "QA_LINK" }]),
          });
          expect(await get(otherLead)).toBeNull();
          expect(await get(own, other)).toBeNull();
          expect(await get(closed)).toMatchObject({ canEdit: false, choices: [] });
          await expectDbError(db, write, [org, otherLead, 0, branch], /permission/i);
          await expectDbError(db, write, [org, closed, 0, branch], /permission/i);
          await expectDbError(db, "select * from private.workspace_lead_branches", [], /permission/i);
          expect(await set(0, foreign)).toBe("unavailable");
          expect(await set(0, archived)).toBe("unavailable");
          expect(await set(0, branch)).toBe("saved");
          expect(await set(0, null)).toBe("conflict");
          expect(await set(1, branch)).toBe("unchanged");
          expect(await get()).toMatchObject({ current: { id: branch, archived: false }, revision: 1 });
          await db.query("reset role");
          const record = await db.query("select owner_id from leads where id=$1", [own]);
          expect(record.rows[0].owner_id).toBe(actor);
          const membership = await db.query(
            "select branch_id from organization_memberships where organization_id=$1 and user_id=$2",
            [org, actor],
          );
          expect(membership.rows[0].branch_id).toBeNull();
          await db.query("update workspace_branches set archived_at=now() where id=$1", [branch]);
          await db.query("set local role authenticated");
          expect(await get()).toMatchObject({ current: { id: branch, archived: true }, revision: 1 });
          expect(await set(1, branch)).toBe("unavailable");
          expect(await set(1, null)).toBe("saved");
          expect(await get()).toMatchObject({ current: null, revision: 2 });
          expect(await set(0, null)).toBe("conflict");
          await db.query("reset role");
          const audit = await db.query(
            "select count(*)::int n from audit_logs where organization_id=$1 and entity_id=$2 and action='lead.branch_changed'",
            [org, own],
          );
          expect(audit.rows[0].n).toBe(2);
          await db.query(
            "insert into field_permissions(organization_id,role_id,entity,field,access) values($1,$2,'lead','branch_id','read') on conflict(role_id,entity,field) do update set access='read'",
            [org, role],
          );
          await db.query("set local role authenticated");
          expect(await get()).toMatchObject({ canEdit: false, choices: [] });
          await expectDbError(db, write, [org, own, 2, null], /permission/i);
          await db.query("reset role");
          await db.query(
            "update field_permissions set access='hidden' where organization_id=$1 and role_id=$2 and entity='lead' and field='branch_id'",
            [org, role],
          );
          await db.query("set local role authenticated");
          expect(await get()).toBeNull();
        },
      );
    });
  },
);
