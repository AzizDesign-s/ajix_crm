import type { PoolClient } from "pg";
import { afterAll, describe, expect, it } from "vitest";
import { closePool, getPool, orgId, TEST_DATABASE_URL, userId } from "./db-helpers";

const url = TEST_DATABASE_URL ? new URL(TEST_DATABASE_URL) : null;
const enabled =
  url?.hostname === "127.0.0.1" &&
  url.port === "55439" &&
  url.pathname === "/ajix_module_concurrency_qa" &&
  !url.search;
afterAll(closePool);

async function actor(db: PoolClient, id: string, isolation: string) {
  await db.query("begin isolation level " + isolation);
  await db.query("set local lock_timeout='8s'");
  await db.query("set local role authenticated");
  await db.query("select set_config('request.jwt.claims',$1,true)", [
    JSON.stringify({ sub: id, role: "authenticated", aal: "aal2" }),
  ]);
  await db.query("select 1 from public.organizations limit 1");
}

describe.skipIf(!enabled)("disposable module activation concurrency", () => {
  it.each(["read committed", "repeatable read", "serializable"])(
    "serializes conflicting activation and prerequisite removal (%s)",
    async (isolation) => {
      const pool = getPool();
      const location = (await pool.query("show data_directory")).rows[0].data_directory;
      expect(location.replaceAll("\\", "/")).toBe(
        "C:/Users/Admin/AppData/Local/Temp/ajix-org-license-qa-20261222/data",
      );
      const org = await orgId("falcon-interiors"),
        owner = await userId("owner@falcon.dev");
      const a = await pool.connect(),
        b = await pool.connect(),
        setup = await pool.connect();
      const action = "select public.set_module_activation($1,$2,$3)";
      try {
        for (const activateFirst of [true, false]) {
          await setup.query(
            "update public.organization_module_activations set is_active=(module_key='activities') where organization_id=$1 and module_key in ('activities','calendar')",
            [org],
          );
          await setup.query(
            "insert into private.workspace_module_change_fences(organization_id) values($1) on conflict(organization_id) do nothing",
            [org],
          );
          await actor(a, owner, isolation);
          await actor(b, owner, isolation);
          const pid = (await b.query("select pg_backend_pid() pid")).rows[0].pid;
          await a.query(action, [org, activateFirst ? "calendar" : "activities", activateFirst]);
          let settled = false;
          const second = b
            .query(action, [org, activateFirst ? "activities" : "calendar", !activateFirst])
            .then(
              () => ({ error: null }),
              (error) => ({ error: String(error) }),
            )
            .finally(() => {
              settled = true;
            });
          let waiting = false;
          for (let i = 0; i < 30 && !settled; i++) {
            const state = (await setup.query("select wait_event_type from pg_stat_activity where pid=$1", [pid]))
              .rows[0]?.wait_event_type;
            if (state === "Lock") {
              waiting = true;
              break;
            }
            await new Promise((resolve) => setTimeout(resolve, 100));
          }
          await a.query("commit");
          const outcome = await second;
          await b.query("rollback");
          expect(waiting).toBe(true);
          expect(outcome.error).toMatch(/dependent modules|required modules|serialize|concurrent/i);
          const state = (
            await setup.query(
              "select module_key,is_active from public.organization_module_activations where organization_id=$1 and module_key in ('activities','calendar') order by module_key",
              [org],
            )
          ).rows;
          expect(state).toEqual([
            { module_key: "activities", is_active: activateFirst },
            { module_key: "calendar", is_active: activateFirst },
          ]);
        }
      } finally {
        await a.query("rollback");
        await b.query("rollback");
        a.release();
        b.release();
        setup.release();
      }
    },
    20000,
  );
});
