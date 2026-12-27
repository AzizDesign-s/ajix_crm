import { afterAll, describe, expect, it } from "vitest";
import { closePool, orgId, TEST_DATABASE_URL, userId, withSetup } from "./db-helpers";
const url = TEST_DATABASE_URL ? new URL(TEST_DATABASE_URL) : null;
const enabled =
  url?.hostname === "127.0.0.1" &&
  url.port === "55439" &&
  url.pathname === "/ajix_workspace_full_1339_qa" &&
  !url.search;
afterAll(closePool);
describe.skipIf(!enabled)("employee workload local product smoke", () => {
  it("returns pending, overdue and last-30-day counts for the authorized employee", async () => {
    const org = await orgId("falcon-interiors");
    const owner = await userId("owner@falcon.dev");
    let member = "";
    await withSetup(
      async (db) => {
        member = (
          await db.query("select id from public.organization_memberships where organization_id=$1 and user_id=$2", [
            org,
            owner,
          ])
        ).rows[0].id;
        await db.query(
          "insert into public.activities(organization_id,type,subject,owner_id,status,due_at,completed_at) values($1,'task','QA overdue',$2,'open',now()-interval '1 day',null),($1,'task','QA upcoming',$2,'in_progress',now()+interval '1 day',null),($1,'task','QA complete',$2,'completed',now(),now()-interval '1 hour')",
          [org, owner],
        );
      },
      { email: "owner@falcon.dev", aal: "aal2" },
      async (db) => {
        const result = (await db.query("select public.workspace_employee_workload($1,$2) v", [org, member])).rows[0].v;
        expect(result.scope).toBe("own");
        expect(result.pending).toBeGreaterThanOrEqual(2);
        expect(result.overdue).toBeGreaterThanOrEqual(1);
        expect(result.completed).toBeGreaterThanOrEqual(1);
      },
    );
  });
});
