import { randomUUID } from "node:crypto";
import type { PoolClient } from "pg";
import { afterAll, describe, expect, it } from "vitest";
import { closePool, expectDbError, getPool, orgId, TEST_DATABASE_URL, userId } from "./db-helpers";
import { assignDisposableRestrictedLicense } from "./restricted-license-fixture";

const url = TEST_DATABASE_URL ? new URL(TEST_DATABASE_URL) : null;
const enabled =
  url?.hostname === "127.0.0.1" &&
  url.port === "55439" &&
  url.pathname === "/ajix_lite_private_comment_review_qa" &&
  !url.search;
afterAll(closePool);
async function actor(db: PoolClient, id: string, aal: "aal1" | "aal2" = "aal2") {
  await db.query("set local role authenticated");
  await db.query("select set_config('request.jwt.claims',$1,true)", [
    JSON.stringify({ sub: id, role: "authenticated", aal }),
  ]);
}
type Review = {
  state: string;
  configured: boolean;
  revision: number;
  granted_at: string;
  assigned_at: string;
  approval: string;
  version: string;
  reviewed_at: string | null;
};

describe.skipIf(!enabled)("Lite private comment opt-in review", () => {
  it("binds opt-in to approved exact terms, enforces MFA and revision, and allows fail-closed revocation when runtime is off", async () => {
    const org = await orgId("falcon-interiors"),
      foreignOrg = await orgId("oasis-realty");
    const staff = await userId("admin@ajix.dev"),
      owner = await userId("owner@falcon.dev");
    const user = randomUUID(),
      member = randomUUID(),
      role = randomUUID();
    const task = randomUUID(),
      comment = randomUUID();
    const db = await getPool().connect();
    const preview = "select preview_lite_private_comment_review($1,$2,$3) as v";
    const change = "select set_lite_private_comment_review($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) as v";
    const access = "select workspace_lite_private_comments_enabled($1) as v";
    const add = "select workspace_lite_private_task_comments($1,$2,'add',$3,$4) as v";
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
        "insert into organization_roles(id,organization_id,key,name) values($1,$2,'qa_lite_comment_review','QA synthetic role')",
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
      await db.query(
        "insert into activities(id,organization_id,type,subject,owner_id) values($1,$2,'task','Synthetic task',$3)",
        [task, org, user],
      );
      const args = (snapshot: Review, enable: boolean, confirm = true) => [
        org,
        sub,
        member,
        snapshot.version,
        snapshot.approval,
        snapshot.assigned_at,
        snapshot.granted_at,
        snapshot.revision,
        enable,
        confirm,
      ];
      await actor(db, staff);
      const initial = (await query(preview, [org, sub, member])) as Review;
      expect(initial).toMatchObject({ state: "eligible", configured: false, revision: 0, reviewed_at: null });
      expect(await query(preview, [foreignOrg, sub, member])).toBeNull();
      expect(await query(change, args({ ...initial, version: randomUUID() }, true))).toBe("conflict");
      await expectDbError(db, change, args(initial, true, false), /confirm the reviewed/i);
      await actor(db, staff, "aal1");
      await expectDbError(db, change, args(initial, true), /permission/i);
      await actor(db, owner);
      await expectDbError(db, preview, [org, sub, member], /permission/i);
      await expectDbError(db, change, args(initial, true), /permission/i);
      await db.query("reset role");
      await db.query(
        "update private.workspace_lite_assignment_grants set can_use_private_comments=true where membership_id=$1",
        [member],
      );
      await actor(db, user);
      expect(await query(access, [org])).toBe(false);
      await expectDbError(db, add, [org, task, comment, "Private note"], /permission/i);
      await db.query("reset role");
      await db.query(
        "update private.workspace_lite_assignment_grants set can_use_private_comments=false,can_update_status=false where membership_id=$1",
        [member],
      );
      await actor(db, staff);
      expect(await query(change, args(initial, true))).toBe("work_not_granted");
      await db.query("reset role");
      await db.query(
        "update private.workspace_lite_assignment_grants set can_update_status=true where membership_id=$1",
        [member],
      );
      await db.query("update private.restricted_license_runtime set enabled=false where singleton");
      await actor(db, staff);
      expect(await query(change, args(initial, true))).toBe("runtime_off");
      await db.query("reset role");
      await db.query("update private.restricted_license_runtime set enabled=true where singleton");
      await actor(db, staff);
      expect(await query(change, args(initial, true))).toBe("enabled");
      expect(await query(change, args(initial, true))).toBe("conflict");
      const current = (await query(preview, [org, sub, member])) as Review;
      expect(current).toMatchObject({ configured: true, revision: 1, reviewed_at: expect.any(String) });
      await actor(db, user);
      expect(await query(access, [org])).toBe(true);
      expect(await query(add, [org, task, comment, "Private note"])).toEqual({ id: comment });
      await db.query("reset role");
      await db.query("update subscriptions set user_limit=user_limit+1 where id=$1", [sub]);
      await actor(db, user);
      expect(await query(access, [org])).toBe(false);
      await actor(db, staff);
      expect(await query(change, args(current, true))).toBe("terms_not_current");
      await db.query("reset role");
      await db.query("update private.restricted_license_runtime set enabled=false where singleton");
      await actor(db, staff);
      expect(await query(change, args(current, false))).toBe("revoked");
      expect(await query(preview, [org, sub, member])).toMatchObject({
        configured: false,
        revision: 2,
        reviewed_at: null,
      });
      await db.query("reset role");
      const audits = await db.query(
        "select changes from audit_logs where entity_id=$1 and action='subscription.lite_private_comment_review_changed' order by created_at,id",
        [member],
      );
      expect(audits.rows).toHaveLength(2);
      expect(audits.rows.map(({ changes }) => changes.enabled).sort()).toEqual([false, true]);
      expect(audits.rows.every(({ changes }) => changes.capability_version === 1 && !("body" in changes))).toBe(true);
      expect(
        (await db.query("select count(*)::int as n from private.workspace_lite_task_comments where id=$1", [comment]))
          .rows[0].n,
      ).toBe(1);
    } finally {
      await db.query("rollback");
      db.release();
    }
  });
});
