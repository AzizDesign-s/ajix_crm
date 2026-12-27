import { createHash } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { asUser, closePool, expectDbError, getPool, orgId, TEST_DATABASE_URL } from "./db-helpers";
afterAll(closePool);
describe.skipIf(!TEST_DATABASE_URL)("local development schema marker", () => {
  it("returns only a boolean to an authorized customer and refuses another tenant", async () => {
    const org = await orgId("falcon-interiors"),
      other = await orgId("oasis-realty");
    await asUser({ email: "owner@falcon.dev" }, async (db) => {
      expect((await db.query("select public.workspace_development_schema_status($1) ready", [org])).rows[0].ready).toBe(
        true,
      );
      await expectDbError(db, "select public.workspace_development_schema_status($1)", [other], /forbid|permission/i);
    });
    await asUser({ anon: true }, async (db) => {
      await expectDbError(db, "select public.workspace_development_schema_status($1)", [org], /permission/i);
    });
  });
});

describe.skipIf(!TEST_DATABASE_URL)("development exact migration ledger check", () => {
  it("only confirms a matching filename set for an authorized workspace and rejects foreign or anonymous access", async () => {
    const org = await orgId("falcon-interiors"),
      other = await orgId("oasis-realty");
    const { rows } = await getPool().query<{ name: string }>(
      'select name from ajix_meta.schema_migrations order by name collate "C"',
    );
    const digest = createHash("sha256")
      .update(rows.map((row) => row.name).join("\n"))
      .digest("hex");
    await asUser({ email: "owner@falcon.dev" }, async (db) => {
      expect(
        (await db.query("select public.workspace_development_schema_matches($1,$2) matched", [org, digest])).rows[0]
          .matched,
      ).toBe(true);
      expect(
        (await db.query("select public.workspace_development_schema_matches($1,$2) matched", [org, "0".repeat(64)]))
          .rows[0].matched,
      ).toBe(false);
      await expectDbError(
        db,
        "select public.workspace_development_schema_matches($1,$2)",
        [org, "bad"],
        /Invalid schema fingerprint/,
      );
      await expectDbError(
        db,
        "select public.workspace_development_schema_matches($1,$2)",
        [other, digest],
        /forbid|permission/i,
      );
    });
    await asUser({ anon: true }, (db) =>
      expectDbError(db, "select public.workspace_development_schema_matches($1,$2)", [org, digest], /permission/i),
    );
  });
});
