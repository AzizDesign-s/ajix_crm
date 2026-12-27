import { afterAll, describe, expect, it } from "vitest";
import { asUser, closePool, expectDbError, orgId, TEST_DATABASE_URL, userId } from "./db-helpers";

const url = TEST_DATABASE_URL ? new URL(TEST_DATABASE_URL) : null;
const enabled = Boolean(
  url &&
  url.pathname === "/ajix_workspace_grants_qa" &&
  ["127.0.0.1", "localhost", "[::1]"].includes(url.hostname) &&
  !url.search,
);
afterAll(closePool);

describe.skipIf(!enabled)("explicit workspace grants with hosted-style defaults disabled", () => {
  it("allows scoped metadata and activity SELECT/INSERT/UPDATE but no hard-delete or raw CRM grants", async () => {
    const org = await orgId("falcon-interiors"),
      other = await orgId("oasis-realty");
    const owner = await userId("owner@falcon.dev");
    await asUser({ email: "owner@falcon.dev" }, async (db) => {
      expect(
        (await db.query("select id,name from public.organization_roles where organization_id=$1", [org])).rows.length,
      ).toBeGreaterThan(0);
      expect(
        (await db.query("select id,name from public.organization_roles where organization_id=$1", [other])).rows,
      ).toEqual([]);
      expect(
        (await db.query("select user_id,status from public.organization_memberships where organization_id=$1", [org]))
          .rows.length,
      ).toBeGreaterThan(0);
      expect((await db.query("select key from public.permissions limit 1")).rows).toHaveLength(1);
      const activity = (
        await db.query(
          "insert into public.activities(organization_id,type,subject,owner_id) values($1,'task','Disposable grant test',$2) returning id",
          [org, owner],
        )
      ).rows[0].id;
      expect(
        (await db.query("update public.activities set status='completed' where id=$1 returning status", [activity]))
          .rows,
      ).toEqual([{ status: "completed" }]);
      expect(
        (await db.query("select id,subject from public.activities where organization_id=$1", [other])).rows,
      ).toEqual([]);
      const {
        rows: [grants],
      } = await db.query(
        "select has_table_privilege('authenticated','public.activities','DELETE') hard_delete, has_column_privilege('authenticated','public.leads','email','SELECT') raw_lead, has_column_privilege('authenticated','public.invitations','token_hash','SELECT') token, has_column_privilege('authenticated','public.profiles','email','SELECT') email, has_column_privilege('authenticated','public.profiles','phone','SELECT') phone",
      );
      expect(grants).toEqual({ hard_delete: false, raw_lead: false, token: false, email: false, phone: false });
    });
  });
  it("returns team-member email only through the authorized directory, and profile only for self", async () => {
    const org = await orgId("falcon-interiors"),
      other = await orgId("oasis-realty");
    await asUser({ email: "sara@falcon.dev" }, async (db) => {
      const roster = (await db.query("select name,email from public.workspace_member_directory($1)", [org])).rows;
      expect(roster.some((r) => r.name.length > 0)).toBe(true);
      expect(roster.every((r) => r.email === "")).toBe(true);
      expect((await db.query("select public.workspace_own_profile() profile")).rows[0].profile).toMatchObject({
        email: "sara@falcon.dev",
      });
      await expectDbError(db, "select * from public.workspace_member_directory($1)", [other], /permission/i);
    });
    await asUser({ email: "owner@falcon.dev" }, async (db) => {
      expect(
        (
          await db.query("select email from public.workspace_member_directory($1) where email=$2", [
            org,
            "sara@falcon.dev",
          ])
        ).rows,
      ).toEqual([{ email: "sara@falcon.dev" }]);
    });
  });
});
