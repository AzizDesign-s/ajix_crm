import { afterAll, describe, expect, it } from "vitest";
import { closePool, expectDbError, getPool, orgId, TEST_DATABASE_URL, userId, withSetup } from "./db-helpers";
const url = TEST_DATABASE_URL ? new URL(TEST_DATABASE_URL) : null;
const enabled =
  process.env.AJIX_DISPOSABLE_ROUND_ROBIN === "1" &&
  url?.hostname === "127.0.0.1" &&
  url.port === "55439" &&
  url.pathname === "/ajix_round_robin_qa" &&
  !url.search;
afterAll(closePool);
const preview = "select public.preview_workspace_lead_round_robin($1,$2,$3) data";
const confirm = "select public.confirm_workspace_lead_round_robin($1,$2,$3,$4,$5,$6) data";
type Candidate = { status: string; source_owner: string | null; candidate_id: string; generation: string };
describe.skipIf(!enabled)("manual round robin", () => {
  it("rotates only after confirmation and denies stale, foreign, role, archived and converted leads", async () => {
    const org = await orgId("falcon-interiors"),
      foreign = await orgId("oasis-realty"),
      owner = await userId("owner@falcon.dev"),
      manager = await userId("manager@falcon.dev");
    let a: string, b: string, archived: string, converted: string;
    await withSetup(
      async (db) => {
        const make = async () =>
          (
            await db.query(
              "insert into public.leads(organization_id,first_name,status_id) select $1,'Synthetic round robin',id from public.lead_statuses where organization_id=$1 and category='open' limit 1 returning id",
              [org],
            )
          ).rows[0].id;
        a = await make();
        b = await make();
        archived = await make();
        // Lifecycle guards reject leads inserted as archived or converted.
        await db.query("select private.allow_workflow('lead_restore')");
        await db.query("update public.leads set archived_at=now() where id=$1", [archived]);
        await db.query("select private.end_workflow('lead_restore')");
        converted = (
          await db.query("select id from public.leads where organization_id=$1 and converted_at is not null limit 1", [
            org,
          ])
        ).rows[0].id;
      },
      { email: "owner@falcon.dev" },
      async (db) => {
        const read = async (id: string): Promise<Candidate> => (await db.query(preview, [org, id, 500])).rows[0].data;
        const run = async (id: string, c: Candidate, limit = 500) =>
          (await db.query(confirm, [org, id, c.source_owner, c.candidate_id, limit, c.generation])).rows[0].data;
        const initial = await read(a),
          old = await read(b);
        expect(initial.status).toBe("suggested");
        expect(old.candidate_id).toBe(initial.candidate_id);
        expect(await read(a)).toEqual(initial);
        await expectDbError(db, preview, [foreign, a, 500], /permission/i);
        await expectDbError(db, preview, [org, archived, 500], /permission/i);
        await expectDbError(db, preview, [org, converted, 500], /permission/i);
        await expectDbError(db, "select last_owner from private.lead_round_robin_cursor", [], /permission/i);
        expect(await run(a, initial)).toBe("assigned");
        expect(await run(b, old)).toBe("stale");
        const fresh = await read(b);
        expect(fresh.candidate_id).not.toBe(initial.candidate_id);
        expect(await run(b, fresh)).toBe("assigned");
        const owners = (await db.query("select id,owner_id from public.leads where id in ($1,$2)", [a, b])).rows;
        expect(owners.find((row) => row.id === a)?.owner_id).toBe(initial.candidate_id);
        expect(owners.find((row) => row.id === b)?.owner_id).toBe(fresh.candidate_id);
        const claims = async (sub: string) =>
          db.query("select set_config('request.jwt.claims',$1,true)", [
            JSON.stringify({ sub, role: "authenticated", aal: "aal1" }),
          ]);
        await claims(manager);
        await expectDbError(db, preview, [org, b, 500], /permission/i);
        await claims(owner);
        const beforeLimit = await read(b);
        await db.query("reset role");
        const candidates = (
          await db.query(
            "select user_id from public.organization_memberships where organization_id=$1 and status='active' and license_key='full'",
            [org],
          )
        ).rows;
        for (const candidate of candidates)
          await db.query(
            "insert into public.leads(organization_id,first_name,status_id,owner_id) select $1,'Synthetic capacity reached',id,$2 from public.lead_statuses where organization_id=$1 and category='open' limit 1",
            [org, candidate.user_id],
          );
        await db.query("set local role authenticated");
        expect(await run(b, beforeLimit, 1)).toBe("stale");
        expect((await db.query(preview, [org, b, 1])).rows[0].data).toEqual({ status: "no_candidate" });
      },
    );
  });
  it("returns stale without blocking on another transaction's held tenant fence", async () => {
    const org = await orgId("falcon-interiors"),
      owner = await userId("owner@falcon.dev");
    const main = (
      await getPool().query(
        "select id from public.leads where organization_id=$1 and archived_at is null and converted_at is null and deleted_at is null limit 1",
        [org],
      )
    ).rows[0].id;
    const writer = await getPool().connect(),
      reader = await getPool().connect();
    try {
      await reader.query("begin");
      await reader.query("set local role authenticated");
      await reader.query("select set_config('request.jwt.claims',$1,true)", [
        JSON.stringify({ sub: owner, role: "authenticated", aal: "aal1" }),
      ]);
      const selected = (await reader.query(preview, [org, main, 500])).rows[0].data;
      await writer.query("begin");
      await writer.query(
        "select generation from private.lead_assignment_generation where organization_id=$1 for update",
        [org],
      );
      expect(
        (
          await reader.query(confirm, [
            org,
            main,
            selected.source_owner,
            selected.candidate_id,
            500,
            selected.generation,
          ])
        ).rows[0].data,
      ).toBe("stale");
    } finally {
      await writer.query("rollback");
      await reader.query("rollback");
      writer.release();
      reader.release();
    }
  });
});
