import { afterAll, describe, expect, it } from "vitest";
import type { PoolClient } from "pg";
import { closePool, expectDbError, getPool, orgId, TEST_DATABASE_URL, userId } from "./db-helpers";

const url = TEST_DATABASE_URL ? new URL(TEST_DATABASE_URL) : null;
const enabled = url?.hostname === "127.0.0.1" && url.pathname === "/ajix_lead_assignment_confirm_qa" && !url.search;
afterAll(closePool);
const preview = "select public.preview_workspace_lead_assignment($1,$2,500) as v";
const confirm = "select public.confirm_workspace_lead_suggestion($1,$2,$3,$4,500,$5) as v";
type Suggestion = { source_owner: string | null; candidate_id: string; generation: string; status: "suggested" };

async function login(db: PoolClient, user: string) {
  await db.query("set local role authenticated");
  await db.query("select set_config('request.jwt.claims',$1,true)", [
    JSON.stringify({ sub: user, role: "authenticated", aal: "aal1" }),
  ]);
}

describe.skipIf(!enabled)("atomic per-workspace suggested lead assignment", () => {
  it("rejects concurrent workspace and same-row changes; preserves foreign workspace isolation and transactional audit", async () => {
    const [org, other, admin, foreignAdmin] = await Promise.all([
      orgId("falcon-interiors"),
      orgId("oasis-realty"),
      userId("owner@falcon.dev"),
      userId("owner@oasis.dev"),
    ]);
    const leads = (
      await getPool().query(
        "select l.id from public.leads l join public.lead_statuses s on s.organization_id=l.organization_id and s.id=l.status_id where l.organization_id=$1 and l.deleted_at is null and l.archived_at is null and l.converted_at is null and s.category not in ('converted','unqualified') order by l.id limit 3",
        [org],
      )
    ).rows;
    const [main, otherLead, third] = leads.map((l) => l.id);
    const lock = await getPool().connect(),
      db = await getPool().connect();
    const read = async (id: string): Promise<Suggestion> => (await db.query(preview, [org, id])).rows[0].v;
    const apply = async (id: string, s: Suggestion, orgId = org) =>
      (await db.query(confirm, [orgId, id, s.source_owner, s.candidate_id, s.generation])).rows[0].v;
    try {
      await db.query("begin");
      await login(db, admin);
      const first = await read(main);
      expect(first).toMatchObject({
        status: "suggested",
        generation: expect.any(String),
        candidate_id: expect.any(String),
      });
      await lock.query("begin");
      await lock.query("update public.leads set archived_at=now() where id=$1", [otherLead]);
      expect(await apply(main, first)).toBe("stale");
      await lock.query("rollback");
      await db.query("rollback");

      await db.query("begin");
      await login(db, admin);
      const same = await read(main);
      await lock.query("begin");
      await lock.query("select id from public.leads where id=$1 for update", [main]);
      expect(await apply(main, same)).toBe("stale");
      await lock.query("rollback");
      await db.query("rollback");

      await db.query("begin");
      await login(db, admin);
      const fresh = await read(main);
      // An unrelated workspace counter does not invalidate this suggestion.
      await db.query("reset role");
      await db.query("update private.lead_assignment_generation set generation=generation+1 where organization_id=$1", [
        other,
      ]);
      await login(db, admin);
      expect(await apply(main, { ...fresh, candidate_id: admin === fresh.candidate_id ? foreignAdmin : admin })).toBe(
        "stale",
      );
      const thirdBefore = await read(third);
      await db.query("reset role");
      await db.query("update public.leads set archived_at=now() where id=$1", [otherLead]);
      await login(db, admin);
      expect(await apply(third, thirdBefore)).toBe("stale");
      const current = await read(main);
      expect(await apply(main, current)).toBe("assigned");
      expect(await apply(main, current)).toBe("stale");
      expect((await db.query("select owner_id from public.leads where id=$1", [main])).rows[0].owner_id).toBe(
        current.candidate_id,
      );
      await login(db, foreignAdmin);
      await expectDbError(
        db,
        confirm,
        [org, main, current.source_owner, current.candidate_id, current.generation],
        /permission|forbid/i,
      );
      await db.query("reset role");
      const audit = (
        await db.query(
          "select count(*)::int n from public.audit_logs where organization_id=$1 and entity_id=$2 and action='lead.assignment_suggestion_confirmed'",
          [org, main],
        )
      ).rows[0].n;
      expect(audit).toBe(1);
    } finally {
      await lock.query("rollback");
      await db.query("rollback");
      lock.release();
      db.release();
    }
  });
});
