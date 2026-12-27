import { afterAll, describe, expect, it } from "vitest";
import { asUser, closePool, expectDbError, orgId, TEST_DATABASE_URL } from "./db-helpers";

const url = TEST_DATABASE_URL ? new URL(TEST_DATABASE_URL) : null;
const enabled =
  url?.hostname === "127.0.0.1" &&
  url.port === "55439" &&
  url.pathname === "/ajix_workspace_business_hours_qa" &&
  !url.search;
afterAll(closePool);

describe.skipIf(!enabled)("workspace business hours", () => {
  it("persists ordered weekdays and times, audits the update, and rejects malformed or cross-workspace writes", async () => {
    const org = await orgId("falcon-interiors");
    const other = await orgId("oasis-realty");
    const save =
      "select workspace_save_configuration_with_schedule($1,1,'yyyy-MM-dd',true,5,'VAT',true,30,'QT','','09:00',$2,$3::integer[])";
    const legacy = "select workspace_save_configuration($1,1,'yyyy-MM-dd',true,5,'VAT',true,30,'QT','','09:30',$2)";
    const load = "select workspace_read_configuration($1)->'business_hours' as hours";
    await asUser({ email: "owner@falcon.dev" }, async (db) => {
      expect((await db.query(load, [org])).rows[0].hours.days).toBeInstanceOf(Array);
      for (const days of [[], [0, 0], [7], [1, null]]) {
        await expectDbError(db, save, [org, "17:00", days], /working days/);
      }
      for (const end of ["09:00", "08:59", "24:00"]) {
        await expectDbError(db, save, [org, end, [0]], /invalid workspace configuration/i);
      }
      await expectDbError(db, save, [other, "17:00", [0]], /permission/i);
      await db.query(save, [org, "17:00", [6, 0, 4]]);
      expect((await db.query(load, [org])).rows[0].hours).toEqual({ days: [0, 4, 6], start: "09:00", end: "17:00" });
      await expectDbError(db, legacy, [org, "08:00"], /invalid workspace configuration/i);
      await db.query(legacy, [org, "17:30"]);
      expect((await db.query(load, [org])).rows[0].hours).toEqual({ days: [0, 4, 6], start: "09:30", end: "17:30" });
      await expectDbError(
        db,
        "update organization_settings set business_hours='{}' where organization_id=$1",
        [org],
        /permission/i,
      );
      await db.query("reset role");
      const logs = await db.query(
        "select changes->'business_hours'->'to' as hours from audit_logs where organization_id=$1 and entity_type='organization_settings' and changes?'business_hours'",
        [org],
      );
      expect(logs.rows).toContainEqual({ hours: { days: [0, 4, 6], start: "09:30", end: "17:30" } });
    });
    await asUser({ email: "sara@falcon.dev" }, async (db) => {
      await expectDbError(db, load, [org], /permission/i);
      await expectDbError(db, save, [org, "17:00", [0]], /permission/i);
    });
  });
});
