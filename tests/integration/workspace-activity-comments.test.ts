import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { closePool, expectDbError, orgId, TEST_DATABASE_URL, userId, withSetup } from "./db-helpers";
afterAll(closePool);
describe.skipIf(!TEST_DATABASE_URL)("scoped activity comments", () => {
  it("permits own add/edit/remove only within selected visible activity, rejects stale and preserves no body in audit", async () => {
    const org = await orgId("falcon-interiors"),
      other = await orgId("oasis-realty"),
      owner = await userId("owner@falcon.dev"),
      actor = await userId("sara@falcon.dev");
    let activity = "";
    await withSetup(
      async (db) => {
        activity = (
          await db.query(
            "select id from public.activities where organization_id=$1 and owner_id=$2 and deleted_at is null limit 1",
            [org, actor],
          )
        ).rows[0].id;
        for (const permission of ["activities.read", "activities.update"]) {
          await db.query(
            "insert into public.role_permissions(organization_id,role_id,permission_key,scope) select organization_id,role_id,$3,'own' from public.organization_memberships where organization_id=$1 and user_id=$2 on conflict(role_id,permission_key) do update set scope=excluded.scope",
            [org, actor, permission],
          );
        }
      },
      { email: "sara@falcon.dev" },
      async (db) => {
        const call = "select public.workspace_activity_comments($1,$2,$3,$4,$5,$6) result";
        const operation = async (op: string, id: string | null, body: string | null, expected: string | null) =>
          (await db.query(call, [org, activity, op, id, body, expected])).rows[0].result;
        const requestId = randomUUID();
        const created = await operation("add", requestId, "Synthetic comment body", null);
        expect(await operation("add", requestId, "Synthetic comment body", null)).toEqual(created);
        const rows = (await operation("list", null, null, null)).rows;
        const current = rows.find((r: { id: string }) => r.id === created.id);
        expect(current).toMatchObject({ mine: true, body: "Synthetic comment body" });
        await expectDbError(db, call, [other, activity, "list", null, null, null], /forbid|permission/i);
        await expectDbError(db, "select body from private.workspace_activity_comments", [], /permission/i);
        await db.query("select set_config('request.jwt.claims',$1,true)", [
          JSON.stringify({ sub: owner, role: "authenticated", aal: "aal2" }),
        ]);
        const visible = (await operation("list", null, null, null)).rows.find(
          (r: { id: string }) => r.id === created.id,
        );
        expect(visible.mine).toBe(false);
        await expectDbError(
          db,
          call,
          [org, activity, "edit", created.id, "Not mine", current.updated_at],
          /forbid|permission/i,
        );
        await db.query("select set_config('request.jwt.claims',$1,true)", [
          JSON.stringify({ sub: actor, role: "authenticated", aal: "aal1" }),
        ]);
        await operation("edit", created.id, "Edited synthetic body", current.updated_at);
        await expectDbError(
          db,
          call,
          [org, activity, "remove", created.id, null, current.updated_at],
          /changed|refresh/i,
        );
        const edited = (await operation("list", null, null, null)).rows.find(
          (r: { id: string }) => r.id === created.id,
        );
        expect(edited.body).toBe("Edited synthetic body");
        await operation("remove", created.id, null, edited.updated_at);
        expect((await operation("list", null, null, null)).rows.some((r: { id: string }) => r.id === created.id)).toBe(
          false,
        );
        await db.query("reset role");
        const audit = (await db.query("select summary,changes from public.audit_logs where entity_id=$1", [created.id]))
          .rows;
        expect(audit.length).toBe(3);
        expect(JSON.stringify(audit)).not.toContain("Synthetic comment body");
        expect(JSON.stringify(audit)).not.toContain("Edited synthetic body");
      },
    );
  });
});
