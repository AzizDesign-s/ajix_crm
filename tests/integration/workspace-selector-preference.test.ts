import { afterAll, describe, expect, it } from "vitest";
import { closePool, expectDbError, orgId, TEST_DATABASE_URL, userId, withSetup } from "./db-helpers";
const url = TEST_DATABASE_URL ? new URL(TEST_DATABASE_URL) : null;
const enabled =
  url?.hostname === "127.0.0.1" &&
  url.port === "55439" &&
  url.pathname === "/ajix_workspace_full_1348_qa" &&
  !url.search;
afterAll(closePool);
describe.skipIf(!enabled)("private account workspace selector preferences", () => {
  it("persists default and recent choices only for current authorized Full workspaces, filtering revoked membership and other accounts", async () => {
    const first = await orgId("falcon-interiors"),
      second = await orgId("oasis-realty"),
      foreign = await orgId("nimbus-it"),
      actor = await userId("sara@falcon.dev"),
      peer = await userId("rahul@falcon.dev");
    await withSetup(
      async (db) => {
        const role = (
          await db.query(
            "select id from public.organization_roles where organization_id=$1 and not is_superuser order by rank limit 1",
            [second],
          )
        ).rows[0].id;
        await db.query(
          "insert into public.organization_memberships(organization_id,user_id,role_id,status,license_key) values($1,$2,$3,'active','full')",
          [second, actor, role],
        );
      },
      { email: "sara@falcon.dev", aal: "aal2" },
      async (db) => {
        const sql = "select public.workspace_selector_preference($1,$2) as data";
        const run = async (operation: string, id: string | null = null) =>
          (await db.query(sql, [operation, id])).rows[0].data;
        expect(await run("read")).toEqual({ default_org: null, recent: [] });
        expect(await run("default", second)).toMatchObject({ default_org: second });
        await run("visit", first);
        await run("visit", second);
        expect(await run("visit", first)).toEqual({ default_org: second, recent: [first, second] });
        await expectDbError(db, sql, ["default", foreign], /permission/i);
        await db.query("select set_config('request.jwt.claims',$1,true)", [
          JSON.stringify({ sub: peer, role: "authenticated", aal: "aal2" }),
        ]);
        expect(await run("read")).toEqual({ default_org: null, recent: [] });
        await db.query("reset role");
        await db.query(
          "update public.organization_memberships set status='deactivated' where organization_id=$1 and user_id=$2",
          [second, actor],
        );
        await db.query("set local role authenticated");
        await db.query("select set_config('request.jwt.claims',$1,true)", [
          JSON.stringify({ sub: actor, role: "authenticated", aal: "aal2" }),
        ]);
        expect(await run("read")).toEqual({ default_org: null, recent: [first] });
      },
    );
  });
});
