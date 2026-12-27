import { afterAll, describe, expect, it } from "vitest";
import { closePool, orgId, TEST_DATABASE_URL, withSetup } from "./db-helpers";
const url = TEST_DATABASE_URL ? new URL(TEST_DATABASE_URL) : null;
const enabled =
  url?.hostname === "127.0.0.1" &&
  url.port === "55439" &&
  url.pathname === "/ajix_workspace_record_revision_qa" &&
  !url.search;
afterAll(closePool);
describe.skipIf(!enabled)("standard record revision compare-and-update", () => {
  it("atomically rejects a stale revision for all five CRM editors without overwriting the first update", async () => {
    const org = await orgId("falcon-interiors"),
      other = await orgId("oasis-realty");
    const cases = [
      ["leads", "company_name"],
      ["contacts", "job_title"],
      ["companies", "description"],
      ["deals", "description"],
      ["products", "description"],
    ] as const;
    const records = new Map<string, { id: string; stamp: string }>();
    await withSetup(
      async (db) => {
        for (const [table] of cases) {
          const row = (
            await db.query(
              `select id, updated_at::text as stamp from ${table} where organization_id=$1 and deleted_at is null limit 1`,
              [org],
            )
          ).rows[0];
          if (!row) throw new Error("Missing disposable fixture: " + table);
          records.set(table, row);
        }
      },
      { email: "owner@falcon.dev" },
      async (db) => {
        for (const [table, field] of cases) {
          const r = records.get(table)!;
          const save = `update ${table} set ${field}=$1 where id=$2 and organization_id=$3 and deleted_at is null and updated_at=$4 returning id`;
          expect((await db.query(save, ["First edit", r.id, other, r.stamp])).rowCount).toBe(0);
          expect((await db.query(save, ["First edit", r.id, org, r.stamp])).rowCount).toBe(1);
          expect((await db.query(save, ["Stale edit", r.id, org, r.stamp])).rowCount).toBe(0);
          expect((await db.query(`select ${field} as value from ${table} where id=$1`, [r.id])).rows[0].value).toBe(
            "First edit",
          );
        }
      },
    );
  });
});
