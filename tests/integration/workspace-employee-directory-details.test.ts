import { afterAll, describe, expect, it } from "vitest";
import { asUser, closePool, expectDbError, getPool, orgId, TEST_DATABASE_URL } from "./db-helpers";

const url = TEST_DATABASE_URL ? new URL(TEST_DATABASE_URL) : null;
const enabled =
  url?.hostname === "127.0.0.1" &&
  url.port === "55439" &&
  url.pathname === "/ajix_workspace_full_1348_qa" &&
  !url.search;
afterAll(closePool);

describe.skipIf(!enabled)("workspace employee business directory details", () => {
  it("saves, reads and clears optional work details for a fictional employee with revision control", async () => {
    const org = await orgId("oasis-realty");
    const member = (
      await getPool().query(
        "select m.id from public.organization_memberships m join auth.users u on u.id=m.user_id where m.organization_id=$1 and u.email='omar@oasis.dev'",
        [org],
      )
    ).rows[0].id;
    const read = "select workspace_read_employee_directory_details($1,$2) as v";
    const write = "select workspace_save_employee_directory_details($1,$2,$3,$4) as v";
    await asUser({ email: "owner@oasis.dev", aal: "aal2" }, async (db) => {
      expect((await db.query(read, [org, member])).rows[0].v).toEqual({
        details: { employee_code: null, work_phone: null },
        revision: 0,
        editable_fields: ["employee_code", "work_phone"],
      });
      expect(
        (await db.query(write, [org, member, { employee_code: "QA-001", work_phone: "+971 50 000 0000" }, 0])).rows[0]
          .v,
      ).toBe(1);
      expect((await db.query(read, [org, member])).rows[0].v).toMatchObject({
        details: { employee_code: "QA-001", work_phone: "+971 50 000 0000" },
        revision: 1,
      });
      await expectDbError(db, write, [org, member, { employee_code: "QA-002" }, 0], /changed/i);
      expect((await db.query(write, [org, member, { work_phone: "" }, 1])).rows[0].v).toBe(2);
      expect((await db.query(read, [org, member])).rows[0].v).toMatchObject({
        details: { employee_code: "QA-001", work_phone: null },
        revision: 2,
      });
    });
  });
});
