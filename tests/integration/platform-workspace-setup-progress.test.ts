import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { closePool, expectDbError, orgId, TEST_DATABASE_URL, userId, withSetup } from "./db-helpers";
const u = TEST_DATABASE_URL ? new URL(TEST_DATABASE_URL) : null;
const enabled = Boolean(
  u && u.hostname === "127.0.0.1" && !u.search && u.pathname === "/ajix_workspace_setup_progress_qa",
);
afterAll(closePool);
describe.skipIf(!enabled)("platform customer checklist aggregate", () => {
  it("reports actual persisted counts without identities and preserves ordinary platform MFA", async () => {
    const org = await orgId("falcon-interiors"),
      other = await orgId("oasis-realty"),
      customer = await userId("owner@falcon.dev"),
      limited = await userId("sara@falcon.dev"),
      noPermission = await userId("rahul@falcon.dev");
    const read = "select public.platform_workspace_setup_progress($1) v";
    await withSetup(
      async (db) => {
        const role = async (key: string) =>
          (
            await db.query("insert into public.platform_roles(key,name) values($1,'Synthetic QA role') returning id", [
              key,
            ])
          ).rows[0].id;
        const reader = await role("synthetic-checklist-reader"),
          empty = await role("synthetic-checklist-no-org");
        await db.query(
          "insert into public.platform_role_permissions(role_id,permission_key) values($1,'organizations.read')",
          [reader],
        );
        await db.query(
          "insert into public.platform_users(user_id,role_id,mfa_required) values($1,$2,true),($3,$4,false)",
          [limited, reader, noPermission, empty],
        );
      },
      { email: "owner@falcon.dev", aal: "aal1" },
      async (db) => {
        const get = async (id = org) => (await db.query(read, [id])).rows[0].v;
        const change = async (step: string, state: string) =>
          db.query("select public.save_workspace_setup_step($1,$2,$3)", [org, step, state]);
        const actor = async (sub: string, aal = "aal1") => {
          await db.query("set local role authenticated");
          await db.query("select set_config('request.jwt.claims',$1,true)", [
            JSON.stringify({ sub, role: "authenticated", aal }),
          ]);
        };
        await expectDbError(db, read, [org], /permission|denied/i);
        await actor(limited);
        await expectDbError(db, read, [org], /permission|denied/i);
        await actor(noPermission, "aal2");
        await expectDbError(db, read, [org], /permission|denied/i);
        await actor(limited, "aal2");
        expect(await get()).toEqual({ reviewed: 0, skipped: 0, pending: 8, required_complete: false });
        expect(await get(randomUUID())).toBeNull();
        await actor(customer);
        await change("profile", "reviewed");
        await change("business", "reviewed");
        await change("branding", "skipped");
        await actor(limited, "aal2");
        expect(await get()).toEqual({ reviewed: 2, skipped: 1, pending: 5, required_complete: false });
        await actor(customer);
        await change("review", "reviewed");
        await actor(limited, "aal2");
        expect(await get()).toEqual({ reviewed: 3, skipped: 1, pending: 4, required_complete: true });
        expect(await get(other)).toEqual({ reviewed: 0, skipped: 0, pending: 8, required_complete: false });
        await expectDbError(db, "select updated_by from private.workspace_setup_steps", [], /permission/i);
        await actor(customer);
        await change("profile", "pending");
        await actor(limited, "aal2");
        expect(await get()).toEqual({ reviewed: 1, skipped: 1, pending: 6, required_complete: false });
        await db.query("reset role");
        await db.query("update public.platform_users set mfa_required=false where user_id=$1", [limited]);
        await actor(limited);
        expect(await get()).toEqual({ reviewed: 1, skipped: 1, pending: 6, required_complete: false });
        await db.query("reset role");
        await db.query("set local role anon");
        await expectDbError(db, read, [org], /permission/i);
      },
    );
  });
});
