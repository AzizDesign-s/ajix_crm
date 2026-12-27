import type { PoolClient } from "pg";
import { afterAll, describe, expect, it } from "vitest";
import { closePool, orgId, TEST_DATABASE_URL, userId, withSetup } from "./db-helpers";

afterAll(closePool);
const become = (db: PoolClient, sub: string) =>
  db.query("select set_config('request.jwt.claims',$1,true)", [
    JSON.stringify({ sub, role: "authenticated", aal: "aal2" }),
  ]);

describe.skipIf(!TEST_DATABASE_URL)("audit log with a long history", () => {
  it("opens for the administrator and stays closed to everyone else", async () => {
    const [org, other] = [await orgId("falcon-interiors"), await orgId("oasis-realty")];
    const [sara, oasis] = [await userId("sara@falcon.dev"), await userId("owner@oasis.dev")];
    await withSetup(
      async (db) => {
        await db.query(
          "insert into public.audit_logs(scope,organization_id,actor_type,action,entity_type) select 'organization',$1,'system','qa.long_history','settings' from generate_series(1,12000)",
          [org],
        );
        await db.query(
          "insert into public.audit_logs(scope,organization_id,actor_type,action,entity_type) values('platform',$1,'system','qa.long_history','settings')",
          [org],
        );
      },
      { email: "owner@falcon.dev", aal: "aal2" },
      async (db) => {
        const count = async () =>
          Number((await db.query("select count(*) n from public.audit_logs where action='qa.long_history'")).rows[0].n);
        // One permission check per row took about 1.7 ms, so this would need about 20 seconds.
        await db.query("set local statement_timeout='8s'");
        expect(await count()).toBe(12000);
        await become(db, sara);
        expect(await count()).toBe(0);
        await become(db, oasis);
        expect(await count()).toBe(0);
        const { rows } = await db.query("select private.audit_log_orgs() id");
        expect(rows).toEqual([{ id: other }]);
      },
    );
  }, 30000);
});
