import { afterAll, describe, expect, it } from "vitest";
import { closePool, expectDbError, orgId, TEST_DATABASE_URL, userId, withSetup } from "./db-helpers";
const url = TEST_DATABASE_URL ? new URL(TEST_DATABASE_URL) : null;
const enabled =
  url?.hostname === "127.0.0.1" &&
  url.port === "55439" &&
  url.pathname === "/ajix_workspace_activity_outcome_qa" &&
  !url.search;
afterAll(closePool);

describe.skipIf(!enabled)("Activity outcome role enforcement", () => {
  it("keeps outcome hidden or read-only through checked projections and guards direct and recurring writes", async () => {
    const org = await orgId("falcon-interiors"),
      other = await orgId("oasis-realty");
    const employee = await userId("sara@falcon.dev");
    const sample = "Synthetic private outcome";
    const detail = "select workspace_activity_detail($1,$2)->'record' as record";
    const direct = "update activities set outcome=$1 where organization_id=$2 and id=$3 returning id";
    const write =
      "insert into activities(organization_id,owner_id,type,subject,outcome) values($1,$2,'task','Synthetic task',$3) returning id";
    const series = "select create_workspace_activity_series($1,$2::jsonb) as id";
    const recurring = {
      type: "task",
      subject: "Synthetic repeating task",
      due_at: "2027-01-01T09:00:00Z",
      recurrence: "daily",
      recurrence_until: "2027-01-02",
      outcome: sample,
    };
    for (const access of ["hidden", "read", "edit"] as const) {
      let id = "";
      await withSetup(
        async (db) => {
          id = (await db.query(write, [org, employee, sample])).rows[0].id;
          await db.query(
            "insert into field_permissions(organization_id,role_id,entity,field,access) select organization_id,role_id,'activity','outcome',$3 from organization_memberships where organization_id=$1 and user_id=$2 on conflict(role_id,entity,field) do update set access=excluded.access",
            [org, employee, access],
          );
          await db.query(
            "insert into role_permissions(organization_id,role_id,permission_key,scope) select organization_id,role_id,p.permission_key,'own' from organization_memberships cross join unnest(array['activities.read','activities.create','activities.update']) p(permission_key) where organization_id=$1 and user_id=$2 on conflict(role_id,permission_key) do update set scope=excluded.scope",
            [org, employee],
          );
        },
        { email: "sara@falcon.dev" },
        async (db) => {
          await expectDbError(db, detail, [other, id], /permission/i);
          await expectDbError(db, "select outcome from activities where id=$1", [id], /permission/i);
          await expectDbError(db, "select id from activities where outcome=$1", [sample], /permission/i);
          const record = (await db.query(detail, [org, id])).rows[0].record;
          expect(record).toHaveProperty("subject", "Synthetic task");
          if (access === "hidden") expect(record).not.toHaveProperty("outcome");
          else expect(record).toHaveProperty("outcome", sample);

          if (access !== "edit") {
            for (const value of [null, sample, "different"])
              await expectDbError(db, direct, [value, org, id], /cannot edit Activity outcome/i);
            await expectDbError(db, write, [org, employee, sample], /cannot edit Activity outcome/i);
            await expectDbError(db, series, [org, recurring], /cannot edit Activity outcome/i);
            expect((await db.query(write, [org, employee, null])).rowCount).toBe(1);
            expect(
              (await db.query("update activities set subject='Changed subject' where id=$1 returning id", [id]))
                .rowCount,
            ).toBe(1);
            expect((await db.query(series, [org, { ...recurring, outcome: null }])).rowCount).toBe(1);
          } else {
            expect((await db.query(direct, ["Changed value", org, id])).rowCount).toBe(1);
            expect((await db.query(detail, [org, id])).rows[0].record.outcome).toBe("Changed value");
            expect((await db.query(series, [org, recurring])).rowCount).toBe(1);
          }
        },
      );
    }
    await withSetup(
      async (db) => {
        await expectDbError(
          db,
          "insert into field_permissions(organization_id,role_id,entity,field,access) select organization_id,role_id,'activity','description','hidden' from organization_memberships where organization_id=$1 and user_id=$2",
          [org, employee],
          /field_permissions_entity_check/,
        );
      },
      { email: "owner@falcon.dev" },
      async () => {},
    );
  });
});
