import { randomUUID } from "node:crypto";
import type { PoolClient } from "pg";
import { afterAll, describe, expect, it } from "vitest";
import { closePool, expectDbError, getPool, orgId, TEST_DATABASE_URL, userId } from "./db-helpers";
import { assignDisposableRestrictedLicense } from "./restricted-license-fixture";

const url = TEST_DATABASE_URL ? new URL(TEST_DATABASE_URL) : null;
const enabled =
  url?.hostname === "127.0.0.1" &&
  url.port === "55439" &&
  url.pathname === "/ajix_lite_private_comments_qa" &&
  !url.search;
afterAll(closePool);
async function actor(db: PoolClient, id: string, aal: "aal1" | "aal2" = "aal2") {
  await db.query("set local role authenticated");
  await db.query("select set_config('request.jwt.claims',$1,true)", [
    JSON.stringify({ sub: id, role: "authenticated", aal }),
  ]);
}

describe.skipIf(!enabled)("Lite private comments", () => {
  it("requires the extra opt-in and only returns personal comments on still-assigned Lite tasks", async () => {
    const org = await orgId("falcon-interiors"),
      foreignOrg = await orgId("oasis-realty");
    const staff = await userId("admin@ajix.dev"),
      owner = await userId("owner@falcon.dev");
    const user = randomUUID(),
      member = randomUUID(),
      role = randomUUID();
    const task = randomUUID(),
      otherTask = randomUUID(),
      deleted = randomUUID();
    const fullComment = randomUUID(),
      someoneElses = randomUUID(),
      mine = randomUUID();
    const db = await getPool().connect();
    const list = "select workspace_lite_private_task_comments($1,$2,'list') as v";
    const access = "select workspace_lite_private_comments_enabled($1) as v";
    const add = "select workspace_lite_private_task_comments($1,$2,'add',$3,$4) as v";
    const edit = "select workspace_lite_private_task_comments($1,$2,'edit',$3,$4,$5) as v";
    const remove = "select workspace_lite_private_task_comments($1,$2,'remove',$3,null,$4) as v";
    const query = async (sql: string, args: unknown[]) => (await db.query(sql, args)).rows[0].v;
    try {
      await db.query("begin");
      await db.query("update subscriptions set user_limit=100 where organization_id=$1 and status='active'", [org]);
      const sub = (
        await db.query(
          "select id from subscriptions where organization_id=$1 and status in ('active','trialing') order by created_at desc limit 1",
          [org],
        )
      ).rows[0].id;
      await db.query("insert into auth.users(id,email) values($1,$2)", [user, user + "@example.test"]);
      await db.query(
        "insert into organization_roles(id,organization_id,key,name) values($1,$2,'qa_lite_private_comments','QA synthetic role')",
        [role, org],
      );
      await db.query(
        "insert into role_permissions(organization_id,role_id,permission_key,scope) values($1,$2,'activities.read','own'),($1,$2,'activities.update','own')",
        [org, role],
      );
      await db.query(
        "insert into organization_memberships(id,organization_id,user_id,role_id,status) values($1,$2,$3,$4,'active')",
        [member, org, user, role],
      );
      await assignDisposableRestrictedLicense(db, staff, org, sub, member, "lite", true);
      await db.query("select set_config('request.jwt.claims','{}',true)");
      for (const [id, who, removed] of [
        [task, user, null],
        [otherTask, owner, null],
        [deleted, user, new Date()],
      ])
        await db.query(
          "insert into activities(id,organization_id,type,subject,owner_id,deleted_at) values($1,$2,'task','Synthetic task',$3,$4)",
          [id, org, who, removed],
        );
      await db.query(
        "insert into private.workspace_activity_comments(id,organization_id,activity_id,author_id,body) values($1,$2,$3,$4,'Full only')",
        [fullComment, org, task, owner],
      );
      await db.query(
        "insert into private.workspace_lite_task_comments(id,organization_id,task_id,author_id,body) values($1,$2,$3,$4,'Other author')",
        [someoneElses, org, task, owner],
      );
      await actor(db, user);
      expect(await query(access, [org])).toBe(false);
      await expectDbError(db, list, [org, task], /permission/i);
      await db.query("reset role");
      await db.query(
        "update private.workspace_lite_assignment_grants set can_use_private_comments=true where membership_id=$1",
        [member],
      );
      await actor(db, user, "aal1");
      expect(await query(access, [org])).toBe(false);
      await actor(db, user);
      expect(await query(access, [org])).toBe(true);
      expect(await query(list, [org, task])).toEqual({ editable: true, rows: [] });
      await expectDbError(db, list, [org, otherTask], /permission/i);
      await expectDbError(db, list, [org, deleted], /permission/i);
      await expectDbError(db, list, [foreignOrg, task], /permission/i);
      await expectDbError(db, "select workspace_activity_comments($1,$2,'list')", [org, task], /permission/i);
      await expectDbError(db, "select body from private.workspace_lite_task_comments", [], /permission/i);
      await expectDbError(db, edit, [org, task, someoneElses, "Not allowed", null], /permission/i);
      expect(await query(add, [org, task, mine, "Own private body"])).toEqual({ id: mine });
      expect(await query(add, [org, task, mine, "Own private body"])).toEqual({ id: mine });
      const current = (await query(list, [org, task])).rows;
      expect(current).toEqual([
        { id: mine, body: "Own private body", created_at: expect.any(String), updated_at: expect.any(String) },
      ]);
      await expectDbError(db, edit, [org, task, mine, "Replacement", "2020-01-01T00:00:00Z"], /changed/i);
      await query(edit, [org, task, mine, "Edited private body", current[0].updated_at]);
      const scratch = randomUUID();
      await query(add, [org, task, scratch, "Disposable comment"]);
      const toRemove = (await query(list, [org, task])).rows.find((row: { id: string }) => row.id === scratch);
      expect(await query(remove, [org, task, scratch, toRemove.updated_at])).toEqual({ id: scratch });
      expect((await query(list, [org, task])).rows.map((row: { id: string }) => row.id)).toEqual([mine]);
      await db.query("reset role");
      await actor(db, owner);
      await expectDbError(db, list, [org, task], /permission/i);
      const full = await query("select workspace_activity_comments($1,$2,'list') as v", [org, task]);
      expect(full.rows.map((row: { body: string }) => row.body)).toEqual(["Full only"]);
      await db.query("reset role");
      await db.query("update activities set owner_id=$1 where id=$2", [owner, task]);
      await actor(db, user);
      await expectDbError(db, list, [org, task], /permission/i);
      await db.query("reset role");
      await db.query("update activities set owner_id=$1,status='completed' where id=$2", [user, task]);
      await actor(db, user);
      const completed = await query(list, [org, task]);
      expect(completed.editable).toBe(false);
      expect(completed.rows[0].body).toBe("Edited private body");
      await expectDbError(db, remove, [org, task, mine, completed.rows[0].updated_at], /permission/i);
      await db.query("reset role");
      const audited = await db.query(
        "select changes from audit_logs where organization_id=$1 and entity_id=$2 and action like 'lite_task.private_comment.%'",
        [org, mine],
      );
      expect(audited.rows).toEqual([{ changes: { task_id: task } }, { changes: { task_id: task } }]);
      await db.query("update private.restricted_license_runtime set enabled=false where singleton");
      await actor(db, user);
      expect(await query(access, [org])).toBe(false);
      await expectDbError(db, list, [org, task], /permission/i);
    } finally {
      await db.query("rollback");
      db.release();
    }
  });
});
