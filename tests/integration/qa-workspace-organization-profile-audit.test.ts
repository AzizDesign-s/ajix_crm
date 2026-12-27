import { afterAll, describe, expect, it } from "vitest";
import { asUser, closePool, orgId, TEST_DATABASE_URL } from "./db-helpers";
const target = TEST_DATABASE_URL ? new URL(TEST_DATABASE_URL) : null;
const enabled =
  process.env.E2E_LOCAL_AUTH_QA === "1" &&
  target?.hostname === "127.0.0.1" &&
  target.port === "55422" &&
  target.pathname === "/postgres" &&
  !target.search;
afterAll(closePool);
describe.skipIf(!enabled)("isolated metadata-only organization profile history", () => {
  it("records only changed permitted organization profile field names and omits no-op saves", async () => {
    const org = await orgId("falcon-interiors");
    await asUser({ email: "owner@falcon.dev", aal: "aal2" }, async (db) => {
      const read = async () =>
        (
          await db.query(
            "select id,changes from public.audit_logs where scope='organization' and organization_id=$1 and entity_type='workspace_organization_profile' and entity_id=$1 and action='workspace.organization_profile.updated'",
            [org],
          )
        ).rows;
      const before = await read();
      const city = (await db.query("select city from public.organizations where id=$1", [org])).rows[0].city;
      const next = city === "QA fictional city" ? "QA fictional city two" : "QA fictional city";
      await db.query("update public.organizations set city=$2 where id=$1", [org, next]);
      const after = await read();
      expect(after).toHaveLength(before.length + 1);
      const newRows = after.filter((row) => !before.some((previous) => row.id === previous.id));
      expect(newRows).toHaveLength(1);
      expect(newRows[0].changes).toEqual({ fields: ["city"] });
      await db.query("update public.organizations set city=$2 where id=$1", [org, next]);
      expect(await read()).toHaveLength(after.length);
    });
  });
});
