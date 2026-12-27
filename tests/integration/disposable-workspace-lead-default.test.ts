import { afterAll, describe, expect, it } from "vitest";
import { closePool, expectDbError, orgId, userId, TEST_DATABASE_URL, withSetup } from "./db-helpers";
const url = TEST_DATABASE_URL ? new URL(TEST_DATABASE_URL) : null;
const enabled =
  process.env.AJIX_DISPOSABLE_LEAD_DEFAULT === "1" &&
  url?.hostname === "127.0.0.1" &&
  url.port === "55439" &&
  url.pathname === "/ajix_lead_default_qa" &&
  !url.search;
afterAll(closePool);

describe.skipIf(!enabled)("workspace Leads columns default", () => {
  it("requires writable settings and MFA, isolates workspaces, and strips hidden aliases before read", async () => {
    const org = await orgId("falcon-interiors");
    const foreign = await orgId("oasis-realty");
    const owner = await userId("owner@falcon.dev");
    const employee = await userId("sara@falcon.dev");
    const config = { order: ["contact", "priority"], hidden: ["contact"], density: "compact" };
    await withSetup(
      async (db) => {
        await db.query(
          `insert into public.field_permissions(organization_id,role_id,entity,field,access)
        select organization_id,role_id,'lead','email','hidden'
          from public.organization_memberships where organization_id=$1 and user_id=$2
        on conflict(role_id,entity,field) do update set access=excluded.access`,
          [org, employee],
        );
      },
      { email: "owner@falcon.dev", aal: "aal1" },
      async (db) => {
        const rpc = "select public.workspace_lead_table_default($1,$2,$3) as layout";
        const actor = (sub: string, aal: string) =>
          db.query("select set_config('request.jwt.claims',$1,true)", [
            JSON.stringify({ sub, role: "authenticated", aal }),
          ]);
        expect((await db.query(rpc, [org, "read", null])).rows[0]?.layout).toBeNull();
        await expectDbError(db, rpc, [org, "save", JSON.stringify(config)], /permission/i);
        await actor(owner, "aal2");
        await expectDbError(db, rpc, [foreign, "save", JSON.stringify(config)], /permission/i);
        await expectDbError(
          db,
          rpc,
          [org, "save", JSON.stringify({ ...config, q: "extra" })],
          /Invalid workspace column layout/i,
        );
        await expectDbError(
          db,
          rpc,
          [org, "save", JSON.stringify({ ...config, order: ["priority", "priority"] })],
          /Invalid workspace columns/i,
        );
        expect((await db.query(rpc, [org, "save", JSON.stringify(config)])).rows[0]?.layout).toEqual(config);
        await actor(employee, "aal2");
        expect((await db.query(rpc, [org, "read", null])).rows[0]?.layout).toEqual({
          order: ["priority"],
          hidden: [],
          density: "compact",
        });
        await expectDbError(db, rpc, [org, "clear", null], /permission/i);
        await actor(owner, "aal1");
        expect((await db.query(rpc, [org, "read", null])).rows[0]?.layout).toEqual(config);
        await expectDbError(db, rpc, [org, "clear", null], /permission/i);
        await actor(owner, "aal2");
        await db.query(rpc, [org, "clear", null]);
        expect((await db.query(rpc, [org, "read", null])).rows[0]?.layout).toBeNull();
      },
    );
  });
});
