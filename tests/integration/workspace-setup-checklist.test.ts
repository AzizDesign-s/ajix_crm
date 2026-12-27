import { afterAll, describe, expect, it } from "vitest";
import { asUser, closePool, expectDbError, orgId, TEST_DATABASE_URL } from "./db-helpers";
const url = TEST_DATABASE_URL ? new URL(TEST_DATABASE_URL) : null;
afterAll(closePool);
describe.skipIf(!url || !["127.0.0.1", "localhost", "[::1]"].includes(url.hostname) || Boolean(url.search))(
  "workspace setup review checklist",
  () => {
    it("persists review/skip, protects required steps and rejects cross tenant", async () => {
      const org = await orgId("falcon-interiors"),
        other = await orgId("oasis-realty");
      await asUser({ email: "owner@falcon.dev" }, async (db) => {
        expect((await db.query("select read_workspace_setup($1) as state", [org])).rows[0]!.state).toEqual({});
        await expectDbError(db, "select save_workspace_setup_step($1,'review','reviewed')", [org], /Review required/i);
        await expectDbError(db, "select save_workspace_setup_step($1,'profile','skipped')", [org], /Invalid setup/i);
        await expectDbError(db, "select read_workspace_setup($1)", [other], /permission|forbidden/i);
        await db.query("select save_workspace_setup_step($1,'profile','reviewed')", [org]);
        await db.query("select save_workspace_setup_step($1,'business','reviewed')", [org]);
        await db.query("select save_workspace_setup_step($1,'branding','skipped')", [org]);
        await db.query("select save_workspace_setup_step($1,'review','reviewed')", [org]);
        expect((await db.query("select read_workspace_setup($1) as state", [org])).rows[0]!.state).toEqual({
          profile: "reviewed",
          business: "reviewed",
          branding: "skipped",
          review: "reviewed",
        });
        await db.query("select save_workspace_setup_step($1,'profile','pending')", [org]);
        expect((await db.query("select read_workspace_setup($1) as state", [org])).rows[0]!.state).toEqual({
          business: "reviewed",
          branding: "skipped",
        });
      });
      await asUser({ email: "sara@falcon.dev" }, async (db) => {
        await expectDbError(db, "select read_workspace_setup($1)", [org], /permission|forbidden/i);
        await expectDbError(
          db,
          "select save_workspace_setup_step($1,'profile','reviewed')",
          [org],
          /permission|forbidden/i,
        );
      });
    });
  },
);
