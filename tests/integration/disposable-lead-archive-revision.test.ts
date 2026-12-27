import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { closePool, expectDbError, orgId, TEST_DATABASE_URL, userId, withSetup } from "./db-helpers";
const url = TEST_DATABASE_URL ? new URL(TEST_DATABASE_URL) : null;
afterAll(closePool);
describe.skipIf(
  !url ||
    url.hostname !== "127.0.0.1" ||
    url.port !== "55439" ||
    url.pathname !== "/ajix_lead_revision_20261223_qa" ||
    process.env.AJIX_DISPOSABLE_LEAD_REVISION !== "1",
)("lead archive reviewed revision", () => {
  it("rejects stale archive/restore and reports exact partial counts without widening scope", async () => {
    const org = await orgId("falcon-interiors"),
      other = await orgId("oasis-realty"),
      owner = await userId("owner@falcon.dev");
    const stale = randomUUID(),
      fresh = randomUUID(),
      missing = randomUUID();
    await withSetup(
      async (db) => {
        const status = (
          await db.query(
            "select id from lead_statuses where organization_id=$1 and category='open' and is_active limit 1",
            [org],
          )
        ).rows[0].id;
        await db.query(
          "insert into leads(id,organization_id,owner_id,status_id,first_name) values($1,$2,$3,$4,'QA stale'),($5,$2,$3,$4,'QA fresh')",
          [stale, org, owner, status, fresh],
        );
      },
      { email: "owner@falcon.dev", aal: "aal2" },
      async (db) => {
        const state = async (id: string) =>
          (await db.query("select public.workspace_lead_archive_state($1,$2) d", [org, id])).rows[0].d;
        const set = async (id: string, rev: string, archive: boolean) =>
          (await db.query("select public.set_workspace_lead_archive($1,$2,$3,$4) d", [org, id, rev, archive])).rows[0]
            .d;
        const bulk = async (items: unknown) =>
          (await db.query("select public.workspace_bulk_lead_archive($1,$2,true) d", [org, JSON.stringify(items)]))
            .rows[0].d;
        const first = (await state(stale)).revision,
          second = (await state(fresh)).revision;
        await expectDbError(
          db,
          "select private.workspace_set_lead_archive($1,array[$2::uuid],'archive')",
          [org, stale],
          /permission/i,
        );
        expect(await set(stale, first, true)).toBe("saved");
        expect(await set(stale, first, false)).toBe("conflict");
        const archived = (await state(stale)).revision;
        expect(await set(stale, archived, false)).toBe("saved");
        expect(await set(stale, first, true)).toBe("conflict");
        expect(
          await bulk([
            { id: stale, revision: first },
            { id: fresh, revision: second },
            { id: missing, revision: second },
          ]),
        ).toEqual({ requested: 3, updated: 1, unchanged: 0, skipped: 2 });
        expect((await state(stale)).archived_at).toBeNull();
        const now = await state(fresh);
        expect(now.archived_at).not.toBeNull();
        expect(await bulk([{ id: fresh, revision: now.revision }])).toEqual({
          requested: 1,
          updated: 0,
          unchanged: 1,
          skipped: 0,
        });
        await expectDbError(
          db,
          "select public.set_workspace_lead_archive($1,$2,$3,false)",
          [other, fresh, now.revision],
          /permission/i,
        );
        expect((await db.query("select public.workspace_archived_leads($1) d", [org])).rows[0].d.rows).toEqual(
          expect.arrayContaining([expect.objectContaining({ id: fresh, revision: now.revision })]),
        );
        await db.query("reset role");
        const role = (
          await db.query("select role_id from organization_memberships where organization_id=$1 and user_id=$2", [
            org,
            await userId("sara@falcon.dev"),
          ])
        ).rows[0].role_id;
        await db.query(
          "insert into field_permissions(organization_id,role_id,entity,field,access) values($1,$2,'lead','archive','hidden') on conflict(role_id,entity,field) do update set access='hidden'",
          [org, role],
        );
        await db.query("set local role authenticated");
        await db.query("select set_config('request.jwt.claims',$1,true)", [
          JSON.stringify({ sub: await userId("sara@falcon.dev"), role: "authenticated", aal: "aal2" }),
        ]);
        expect(await state(fresh)).toBeNull();
        await expectDbError(
          db,
          "select public.workspace_bulk_lead_archive($1,$2,true)",
          [org, JSON.stringify([{ id: fresh, revision: now.revision }])],
          /permission/i,
        );
      },
    );
  });
});
