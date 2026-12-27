import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { closePool, expectDbError, orgId, TEST_DATABASE_URL, userId, withSetup } from "./db-helpers";
const u = TEST_DATABASE_URL ? new URL(TEST_DATABASE_URL) : null;
const enabled = Boolean(
  u && u.hostname === "127.0.0.1" && !u.search && u.pathname === "/ajix_workspace_builder_run_history_qa",
);
afterAll(closePool);
describe.skipIf(!enabled)("private manual saved definition run history", () => {
  it("keeps only successful timestamps, rechecks the actual current user's field access, and has no worker access", async () => {
    const org = await orgId("falcon-interiors"),
      other = await orgId("oasis-realty"),
      owner = await userId("owner@falcon.dev"),
      actorId = await userId("sara@falcon.dev");
    let role = "";
    await withSetup(
      async (db) => {
        role = (
          await db.query(
            "select role_id from public.organization_memberships where organization_id=$1 and user_id=$2",
            [org, actorId],
          )
        ).rows[0].role_id;
        await db.query(
          "insert into public.role_permissions(organization_id,role_id,permission_key,scope) select $1,$2,key,'own'::public.record_scope from public.permissions where key in ('reports.read','leads.read') on conflict(role_id,permission_key) do update set scope='own'",
          [org, role],
        );
      },
      { email: "sara@falcon.dev" },
      async (db) => {
        const actor = async (sub: string) => {
          await db.query("set local role authenticated");
          await db.query("select set_config('request.jwt.claims',$1,true)", [
            JSON.stringify({ sub, role: "authenticated", aal: "aal1" }),
          ]);
        };
        await db.query(
          "select public.change_workspace_builder_definition($1,'save',null,'Manual QA','leads',array['count'],'2025-01-01','2025-01-02')",
          [org],
        );
        const definition = (await db.query("select public.workspace_builder_definitions($1) v", [org])).rows[0].v[0].id;
        const read = "select public.workspace_builder_run_history($1,$2) v";
        const run = "select public.record_workspace_builder_run($1,$2,$3) v";
        const lookup = async (o = org) => (await db.query(read, [o, definition])).rows[0].v;
        const trigger = async (key: string) => (await db.query(run, [org, definition, key])).rows[0].v;
        expect(await lookup()).toEqual([]);
        const first = randomUUID();
        expect(await trigger(first)).toBe("recorded");
        expect(await trigger(first)).toBe("already_recorded");
        expect(await lookup()).toEqual([{ id: expect.any(String), ran_at: expect.any(String) }]);
        for (let i = 0; i < 10; i++) expect(await trigger(randomUUID())).toBe("recorded");
        expect(await lookup()).toHaveLength(10);
        expect((await lookup()).every((row: object) => Object.keys(row).sort().join(",") === "id,ran_at")).toBe(true);
        await expectDbError(db, read, [other, definition], /permission/i);
        await expectDbError(db, "select * from private.workspace_builder_runs", [], /permission/i);
        await actor(owner);
        expect(await lookup()).toBeNull();
        expect(await trigger(randomUUID())).toBe("not_found");
        await db.query("reset role");
        await db.query("set local role service_role");
        await expectDbError(db, run, [org, definition, randomUUID()], /permission/i);
        await db.query("reset role");
        await db.query(
          "insert into public.field_permissions(organization_id,role_id,entity,field,access) values($1,$2,'lead','status_id','hidden') on conflict(role_id,entity,field) do update set access='hidden'",
          [org, role],
        );
        await actor(actorId);
        await expectDbError(db, read, [org, definition], /permission/i);
        await expectDbError(db, run, [org, definition, randomUUID()], /permission/i);
        await db.query("select public.change_workspace_builder_definition($1,'delete',$2)", [org, definition]);
        await db.query("reset role");
        expect(
          (
            await db.query("select count(*)::int n from private.workspace_builder_runs where definition_id=$1", [
              definition,
            ])
          ).rows[0].n,
        ).toBe(0);
      },
    );
  });
});
