import { afterAll, describe, expect, it } from "vitest";
import { asUser, closePool, orgId, userId, TEST_DATABASE_URL, withSetup } from "./db-helpers";
const url = TEST_DATABASE_URL ? new URL(TEST_DATABASE_URL) : null;
const enabled =
  process.env.E2E_LOCAL_AUTH_QA === "1" &&
  url?.hostname === "127.0.0.1" &&
  url.port === "55422" &&
  url.pathname === "/postgres" &&
  !url.search;
afterAll(closePool);
describe.skipIf(!enabled)("isolated internal meeting participant workflow", () => {
  it("lists, searches, adds and removes one eligible participant for an ordinary owner", async () => {
    const org = await orgId("falcon-interiors");
    const member = await userId("sara@falcon.dev");
    const meeting = "bf457d8f-e8f9-4be0-b9c9-9acc144ceb50";
    await asUser({ email: "owner@falcon.dev", aal: "aal2" }, async (db) => {
      const rpc = async (op: string, user: string | null = null, search: string | null = null) =>
        (
          await db.query("select public.workspace_meeting_participants($1,$2,$3,$4,$5) as v", [
            org,
            meeting,
            op,
            user,
            search,
          ])
        ).rows[0].v;
      expect(await rpc("list")).toEqual({ status: "listed", can_edit: true, rows: [] });
      expect(await rpc("search", null, "Sara")).toEqual({
        status: "matches",
        rows: [{ id: member, name: "Sara Haddad" }],
      });
      expect(await rpc("add", member)).toEqual({ status: "saved" });
      expect(await rpc("add", member)).toEqual({ status: "saved" });
      expect(await rpc("list")).toEqual({
        status: "listed",
        can_edit: true,
        rows: [{ id: member, name: "Sara Haddad" }],
      });
      expect(await rpc("remove", member)).toEqual({ status: "saved" });
      expect(await rpc("list")).toEqual({ status: "listed", can_edit: true, rows: [] });
    });
  });
  it("preserves ordinary read-only participant display for a manager with a read field rule", async () => {
    const org = await orgId("falcon-interiors");
    const manager = await userId("manager@falcon.dev");
    const meeting = "bf457d8f-e8f9-4be0-b9c9-9acc144ceb50";
    await withSetup(
      async (db) => {
        const role = (
          await db.query(
            "select role_id from public.organization_memberships where organization_id=$1 and user_id=$2",
            [org, manager],
          )
        ).rows[0].role_id;
        await db.query(
          "insert into public.field_permissions(organization_id,role_id,entity,field,access) values($1,$2,'activity','participants','read')",
          [org, role],
        );
      },
      { email: "manager@falcon.dev", aal: "aal2" },
      async (db) => {
        const result = (
          await db.query("select public.workspace_meeting_participants($1,$2,'list') as v", [org, meeting])
        ).rows[0].v;
        expect(result).toEqual({ status: "listed", can_edit: false, rows: [] });
      },
    );
  });
});
