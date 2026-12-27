import { afterAll, describe, expect, it } from "vitest";
import { closePool, orgId, TEST_DATABASE_URL, userId, withSetup } from "./db-helpers";

const url = TEST_DATABASE_URL ? new URL(TEST_DATABASE_URL) : null;
const enabled =
  process.env.E2E_LOCAL_AUTH_QA === "1" &&
  url?.hostname === "127.0.0.1" &&
  url.port === "55422" &&
  url.pathname === "/postgres" &&
  !url.search;

afterAll(closePool);

describe.skipIf(!enabled)("My Day recent activity projection", () => {
  it("returns the recent open activities assigned to the signed-in member, with the actual update time", async () => {
    const org = await orgId("falcon-interiors");
    const actor = await userId("owner@falcon.dev");
    const peer = await userId("sara@falcon.dev");
    const state = { id: "", updated: "" };
    await withSetup(
      async (db) => {
        const result = await db.query(
          `insert into public.activities(organization_id,owner_id,type,status,subject,updated_at)
          values($1,$2,'task','open','QA recent open',now()-interval '1 hour')
          returning id,updated_at`,
          [org, actor],
        );
        state.id = result.rows[0].id;
        state.updated = result.rows[0].updated_at.toISOString();
        await db.query(
          `insert into public.activities(organization_id,owner_id,type,status,subject,updated_at,deleted_at)
          values
            ($1,$2,'task','completed','QA completed',now()-interval '1 hour',null),
            ($1,$2,'task','open','QA old',now()-interval '10 days',null),
            ($1,$2,'task','open','QA deleted',now()-interval '1 hour',now()),
            ($1,$3,'task','open','QA peer task',now()-interval '1 hour',null)`,
          [org, actor, peer],
        );
      },
      { email: "owner@falcon.dev", aal: "aal2" },
      async (db) => {
        const { rows } = await db.query("select * from public.workspace_my_recent_activities($1)", [org]);
        expect(rows.filter((row) => row.subject.startsWith("QA "))).toEqual([
          { id: state.id, subject: "QA recent open", due_at: new Date(state.updated) },
        ]);
      },
    );
  });
});
