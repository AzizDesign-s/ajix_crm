import { afterAll, describe, expect, it } from "vitest";
import { closePool, expectDbError, orgId, userId, TEST_DATABASE_URL, withSetup } from "./db-helpers";
const url = TEST_DATABASE_URL ? new URL(TEST_DATABASE_URL) : null;
const enabled =
  process.env.AJIX_DISPOSABLE_SHARED_LEAD_VIEW === "1" &&
  url?.hostname === "127.0.0.1" &&
  url.port === "55439" &&
  url.pathname === "/ajix_shared_lead_view_qa" &&
  !url.search;
afterAll(closePool);

describe.skipIf(!enabled)("workspace shared Lead view", () => {
  it("gates publication on MFA/write and denies the metadata in another workspace or to a hidden-field viewer", async () => {
    const org = await orgId("falcon-interiors");
    const foreign = await orgId("oasis-realty");
    const owner = await userId("owner@falcon.dev");
    const employee = await userId("sara@falcon.dev");
    await withSetup(
      async () => {},
      { email: "owner@falcon.dev", aal: "aal1" },
      async (db) => {
        const rpc = "select public.workspace_shared_lead_view($1,$2,$3) as preset";
        const actor = (sub: string, aal: string) =>
          db.query("select set_config('request.jwt.claims',$1,true)", [
            JSON.stringify({ sub, role: "authenticated", aal }),
          ]);
        expect((await db.query(rpc, [org, "read", null])).rows[0]?.preset).toBeNull();
        await expectDbError(db, rpc, [org, "publish", "high"], /permission/i);
        await actor(owner, "aal2");
        await expectDbError(db, rpc, [foreign, "read", null], /permission/i);
        await expectDbError(db, rpc, [org, "publish", "high&q=secret"], /invalid/i);
        expect((await db.query(rpc, [org, "publish", "high"])).rows[0]?.preset).toBe("high");
        await actor(employee, "aal1");
        expect((await db.query(rpc, [org, "read", null])).rows[0]?.preset).toBe("high");
        await actor(employee, "aal2");
        await expectDbError(db, rpc, [org, "unpublish", null], /permission/i);
        await db.query("reset role");
        await db.query(
          `insert into public.field_permissions(organization_id,role_id,entity,field,access)
        select organization_id,role_id,'lead','priority','hidden' from public.organization_memberships
        where organization_id=$1 and user_id=$2 on conflict(role_id,entity,field)
        do update set access=excluded.access`,
          [org, employee],
        );
        await db.query("set local role authenticated");
        await expectDbError(db, rpc, [org, "read", null], /permission/i);
        await actor(owner, "aal2");
        expect((await db.query(rpc, [org, "unpublish", null])).rows[0]?.preset).toBeNull();
        expect((await db.query(rpc, [org, "read", null])).rows[0]?.preset).toBeNull();
      },
    );
  });
});
