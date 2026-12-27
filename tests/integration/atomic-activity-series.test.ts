import { afterAll, describe, expect, it } from "vitest";
import { closePool, expectDbError, orgId, TEST_DATABASE_URL, withSetup } from "./db-helpers";

const url = TEST_DATABASE_URL ? new URL(TEST_DATABASE_URL) : null;
const enabled = url?.hostname === "127.0.0.1" && url.pathname === "/ajix_activity_series_qa" && !url.search;
afterAll(closePool);
const rpc = "select public.create_workspace_activity_series($1,$2) as id";

describe.skipIf(!enabled)("atomic activity recurrence", () => {
  it("clamps monthly at month end and retains local time across DST", async () => {
    const org = await orgId("falcon-interiors");
    await withSetup(
      async (db) => {
        await db.query("update public.organizations set timezone='America/New_York' where id=$1", [org]);
      },
      { email: "owner@falcon.dev" },
      async (db) => {
        const payload = {
          type: "task",
          subject: "Monthly rollback fixture",
          due_at: "2026-01-31T14:30:00Z",
          recurrence: "monthly",
          recurrence_until: "2026-03-31",
        };
        const id = (await db.query(rpc, [org, JSON.stringify(payload)])).rows[0].id;
        const { rows } = await db.query(
          "select due_at from public.activities where recurrence_parent_id=$1 order by due_at",
          [id],
        );
        expect(rows.map((r: { due_at: Date }) => r.due_at.toISOString())).toEqual([
          "2026-02-28T14:30:00.000Z",
          "2026-03-31T13:30:00.000Z",
        ]);
      },
    );
  });

  it("rolls back the parent and children on a skipped local time and rejects foreign scope and forged parent", async () => {
    const [org, other] = await Promise.all([orgId("falcon-interiors"), orgId("oasis-realty")]);
    await withSetup(
      async (db) => {
        await db.query("update public.organizations set timezone='America/New_York' where id=$1", [org]);
      },
      { email: "owner@falcon.dev" },
      async (db) => {
        const payload = {
          type: "task",
          subject: "Nonexistent rollback fixture",
          due_at: "2026-03-07T07:30:00Z",
          recurrence: "daily",
        };
        await expectDbError(db, rpc, [org, JSON.stringify(payload)], /nonexistent local time/i);
        expect((await db.query("select id from public.activities where subject=$1", [payload.subject])).rowCount).toBe(
          0,
        );
        await expectDbError(db, rpc, [other, JSON.stringify(payload)], /permission|forbid/i);
        await expectDbError(
          db,
          rpc,
          [org, JSON.stringify({ ...payload, recurrence_parent_id: org })],
          /invalid activity series fields/i,
        );
      },
    );
  });

  it("caps additional daily rows at 52 and defaults sparse recurrence to 90 civil days", async () => {
    const org = await orgId("falcon-interiors");
    await withSetup(
      async () => {},
      { email: "owner@falcon.dev" },
      async (db) => {
        const run = async (recurrence: string) => {
          const payload = {
            type: "task",
            subject: "Caps rollback fixture",
            due_at: "2026-01-01T08:00:00Z",
            recurrence,
          };
          const id = (await db.query(rpc, [org, JSON.stringify(payload)])).rows[0].id;
          return (await db.query("select count(*)::int n from public.activities where recurrence_parent_id=$1", [id]))
            .rows[0].n;
        };
        expect(await run("daily")).toBe(52);
        expect(await run("weekly")).toBe(12);
      },
    );
  });
});
