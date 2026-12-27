import { afterAll, describe, expect, it } from "vitest";
import { closePool, expectDbError, orgId, userId, TEST_DATABASE_URL, withSetup } from "./db-helpers";
const url = TEST_DATABASE_URL ? new URL(TEST_DATABASE_URL) : null;
const enabled =
  process.env.AJIX_DISPOSABLE_DIRECTORY_DEFAULT === "1" &&
  url?.hostname === "127.0.0.1" &&
  url.port === "55439" &&
  url.pathname === "/ajix_directory_default_qa" &&
  !url.search;
afterAll(closePool);

describe.skipIf(!enabled)("shared Contacts column defaults", () => {
  it("isolates module, tenant, and field visibility and preserves the legacy Leads route", async () => {
    const org = await orgId("falcon-interiors");
    const foreign = await orgId("oasis-realty");
    const owner = await userId("owner@falcon.dev");
    const employee = await userId("sara@falcon.dev");
    const contact = { order: ["email", "created_at"], hidden: ["email"], density: "compact" };
    const lead = { order: ["priority"], hidden: [], density: "spacious" };
    await withSetup(
      async (db) => {
        await db.query(
          `insert into public.field_permissions(organization_id,role_id,entity,field,access)
        select organization_id,role_id,'contact','email','hidden' from public.organization_memberships
        where organization_id=$1 and user_id=$2 on conflict(role_id,entity,field) do update set access=excluded.access`,
          [org, employee],
        );
      },
      { email: "owner@falcon.dev", aal: "aal2" },
      async (db) => {
        const rpc = "select public.workspace_directory_table_default($1,$2,$3,$4) as layout";
        const rows = (result: { rows: { layout: unknown }[] }) => result.rows[0]?.layout;
        const actor = (sub: string, aal: string) =>
          db.query("select set_config('request.jwt.claims',$1,true)", [
            JSON.stringify({ sub, role: "authenticated", aal }),
          ]);
        await db.query(rpc, [org, "contacts", "save", JSON.stringify(contact)]);
        expect(rows(await db.query(rpc, [org, "leads", "read", null]))).toBeNull();
        await db.query(rpc, [org, "leads", "save", JSON.stringify(lead)]);
        expect(
          rows(await db.query("select public.workspace_lead_table_default($1,'read',null) as layout", [org])),
        ).toEqual(lead);
        expect(rows(await db.query(rpc, [org, "contacts", "read", null]))).toEqual(contact);
        await expectDbError(db, rpc, [org, "companies", "read", null], /permission/i);
        await expectDbError(db, rpc, [foreign, "contacts", "read", null], /permission/i);
        await expectDbError(db, rpc, [org, "contacts", "save", JSON.stringify(lead)], /Invalid workspace columns/i);
        await actor(employee, "aal2");
        expect(rows(await db.query(rpc, [org, "contacts", "read", null]))).toEqual({
          order: ["created_at"],
          hidden: [],
          density: "compact",
        });
        await expectDbError(db, rpc, [org, "contacts", "clear", null], /permission/i);
        await actor(owner, "aal1");
        await expectDbError(db, rpc, [org, "contacts", "clear", null], /permission/i);
        await actor(owner, "aal2");
        await db.query(rpc, [org, "contacts", "clear", null]);
        expect(rows(await db.query(rpc, [org, "contacts", "read", null]))).toBeNull();
        expect(rows(await db.query(rpc, [org, "leads", "read", null]))).toEqual(lead);
      },
    );
  });
});
