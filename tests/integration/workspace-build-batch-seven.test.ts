import type { PoolClient } from "pg";
import { afterAll, describe, expect, it } from "vitest";
import { closePool, expectDbError, orgId, TEST_DATABASE_URL, userId, withSetup } from "./db-helpers";

afterAll(closePool);
const call = async (db: PoolClient, sql: string, p: unknown[]) =>
  (await db.query(`select ${sql} data`, p)).rows[0].data;
const TAG = "public.workspace_bulk_tag($1,$2,$3::uuid[],$4,$5)";
const ARCHIVE = "public.workspace_bulk_directory_archive($1,$2,$3::jsonb)";
const owner = { email: "owner@falcon.dev", aal: "aal2" as const };

describe.skipIf(!TEST_DATABASE_URL)("build batch seven", () => {
  it("tags only records the caller may change and never crosses workspaces", async () => {
    const org = await orgId("falcon-interiors"),
      sara = await userId("sara@falcon.dev"),
      boss = await userId("owner@falcon.dev"),
      outsider = await userId("owner@oasis.dev");
    let tag = "",
      other = "",
      ids: string[] = [];
    await withSetup(
      async (db) => {
        tag = (await db.query("insert into public.tags(organization_id,name) values($1,'QA bulk') returning id", [org]))
          .rows[0].id;
        other = (
          await db.query(
            "insert into public.tags(organization_id,name) select m.organization_id,'QA foreign' from public.organization_memberships m where m.user_id=$1 limit 1 returning id",
            [outsider],
          )
        ).rows[0].id;
        for (const [name, who] of [
          ["QA mine", sara],
          ["QA theirs", boss],
        ])
          ids.push(
            (
              await db.query(
                "insert into public.contacts(organization_id,first_name,owner_id) values($1,$2,$3) returning id",
                [org, name, who],
              )
            ).rows[0].id,
          );
      },
      owner,
      async (db) => {
        expect(await call(db, TAG, [org, "contact", ids, tag, true])).toEqual({
          requested: 2,
          updated: 2,
          unchanged: 0,
          skipped: 0,
        });
        expect(await call(db, TAG, [org, "contact", ids, tag, true])).toMatchObject({ updated: 0, unchanged: 2 });
        await expectDbError(db, `select ${TAG}`, [org, "contact", ids, other, true], /permission/i);
        await expectDbError(db, `select ${TAG}`, [org, "contact", [ids[0], ids[0]], tag, true], /invalid tag/i);
        await expectDbError(db, `select ${TAG}`, [org, "product", ids, tag, true], /permission/i);
        await db.query("select set_config('request.jwt.claims',$1,true)", [
          JSON.stringify({ sub: sara, role: "authenticated", aal: "aal2" }),
        ]);
        const mine = await call(db, TAG, [org, "contact", ids, tag, false]);
        expect(mine.requested).toBe(2);
        expect(mine.updated).toBeGreaterThanOrEqual(1);
        expect(mine.updated + mine.unchanged + mine.skipped).toBe(2);
        await db.query("select set_config('request.jwt.claims',$1,true)", [
          JSON.stringify({ sub: outsider, role: "authenticated", aal: "aal2" }),
        ]);
        await expectDbError(db, `select ${TAG}`, [org, "contact", ids, tag, true], /permission/i);
      },
    );
    ids = [];
  });

  it("archives current revisions and skips a changed record", async () => {
    const org = await orgId("falcon-interiors"),
      boss = await userId("owner@falcon.dev");
    const rows: { id: string; updated_at: string }[] = [];
    await withSetup(
      async (db) => {
        for (const name of ["QA one", "QA two"])
          rows.push(
            (
              await db.query(
                "insert into public.contacts(organization_id,first_name,owner_id) values($1,$2,$3) returning id,updated_at::text",
                [org, name, boss],
              )
            ).rows[0],
          );
      },
      owner,
      async (db) => {
        const items = [
          { id: rows[0]!.id, revision: rows[0]!.updated_at },
          { id: rows[1]!.id, revision: "2020-01-01T00:00:00Z" },
        ];
        expect(await call(db, ARCHIVE, [org, "contact", JSON.stringify(items)])).toEqual({
          requested: 2,
          updated: 1,
          unchanged: 0,
          skipped: 1,
        });
        await expectDbError(db, `select ${ARCHIVE}`, [org, "contact", "[]"], /invalid archive/i);
        await expectDbError(db, `select ${ARCHIVE}`, [org, "lead", JSON.stringify(items)], /invalid archive/i);
      },
    );
  });

  it("offers the new widgets and accepts a layout holding all of them", async () => {
    const org = await orgId("falcon-interiors");
    await withSetup(
      async () => {},
      owner,
      async (db) => {
        await db.query("reset role");
        const ids = await call(db, "private.workspace_dashboard_widget_ids($1)", [org]);
        expect(ids).toEqual(expect.arrayContaining(["approvals", "notifications", "lead-conversion"]));
        const all = await call(db, "private.workspace_dashboard_all_widget_ids()", []);
        expect(all).toHaveLength(22);
        expect(
          await call(db, "private.workspace_dashboard_layout_shape_valid($1::jsonb)", [
            JSON.stringify({ order: all, hidden: all, wide: all }),
          ]),
        ).toBe(true);
        const usable = (order: string[]) =>
          call(db, "private.workspace_dashboard_layout_usable($1::jsonb,$2::text[])", [
            JSON.stringify({ order, hidden: [] }),
            ["notifications"],
          ]);
        expect(await usable(["pipeline", "agenda"])).toBe(false);
        expect(await usable(["pipeline", "notifications"])).toBe(true);
        expect(await usable([])).toBe(true);
      },
    );
  });
});
