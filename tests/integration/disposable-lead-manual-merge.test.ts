import { afterAll, describe, expect, it } from "vitest";
import { closePool, expectDbError, orgId, TEST_DATABASE_URL, userId, withSetup } from "./db-helpers";

const target = TEST_DATABASE_URL ? new URL(TEST_DATABASE_URL) : null;
const enabled =
  process.env.AJIX_DISPOSABLE_LEAD_MERGE === "1" &&
  target?.hostname === "127.0.0.1" &&
  (target.port === "55439" || process.env.GITHUB_ACTIONS === "true") &&
  target.pathname === "/ajix_lead_merge_qa" &&
  !target.search;
afterAll(closePool);

describe.skipIf(!enabled)("manual workspace Lead consolidation", () => {
  it("requires authorization and a current preview and never moves linked records", async () => {
    const org = await orgId("falcon-interiors"),
      other = await orgId("oasis-realty");
    const actor = await userId("sara@falcon.dev"),
      peer = await userId("rahul@falcon.dev"),
      manager = await userId("manager@falcon.dev");
    const records: Record<string, { source: string; target: string; candidate: string }> = {};
    await withSetup(
      async (db) => {
        for (const [key, otherOwner, phone] of [
          ["merge", actor, "+971501122331"],
          ["linked", actor, "+971501122332"],
          ["peer", peer, "+971501122333"],
          ["hidden", actor, "+971501122334"],
        ] as const) {
          const {
            rows: [destination],
          } = await db.query<{ id: string }>(
            "insert into public.leads(organization_id,first_name,owner_id,phone) values($1,'QA retained',$2,$3) returning id",
            [org, otherOwner, phone],
          );
          const {
            rows: [source],
          } = await db.query<{ id: string }>(
            "insert into public.leads(organization_id,first_name,owner_id,phone,job_title) values($1,'QA duplicate',$2,$3,'Research') returning id",
            [org, actor, phone],
          );
          if (!destination || !source) throw Error("Synthetic Lead fixture missing");
          const {
            rows: [candidate],
          } = await db.query<{ id: string }>(
            "select id from public.duplicate_candidates where organization_id=$1 and record_id=$2 and match_id=$3",
            [org, source.id, destination.id],
          );
          if (!candidate) throw Error("Expected recorded duplicate candidate");
          records[key] = { source: source.id, target: destination.id, candidate: candidate.id };
        }
        await db.query(
          "insert into public.notes(organization_id,lead_id,owner_id,body) values($1,$2,$3,'Synthetic linked history')",
          [org, records.linked?.source, actor],
        );
      },
      { email: "sara@falcon.dev" },
      async (db) => {
        const merge = records.merge,
          linked = records.linked,
          foreign = records.peer,
          hidden = records.hidden;
        if (!merge || !linked || !foreign || !hidden) throw Error("Synthetic merge fixtures not ready");
        const apply = async (candidate: string, revision: unknown) =>
          (
            await db.query("select public.workspace_merge_duplicate_lead($1,$2,$3) as merged", [
              org,
              candidate,
              JSON.stringify(revision),
            ])
          ).rows[0]?.merged;
        const read = async (candidate: string, workspace = org) =>
          (await db.query("select public.workspace_lead_merge_preview($1,$2) as plan", [workspace, candidate])).rows[0]
            ?.plan;
        await expectDbError(
          db,
          "select public.resolve_duplicate($1,'merge_into_match')",
          [merge.candidate],
          /permission/i,
        );
        await expectDbError(
          db,
          "select public.workspace_lead_merge_preview($1,$2)",
          [other, merge.candidate],
          /permission/i,
        );
        await expectDbError(
          db,
          "select public.workspace_lead_merge_preview($1,$2)",
          [org, foreign.candidate],
          /permission/i,
        );
        await expectDbError(
          db,
          "select public.workspace_resolve_lead_duplicate($1,$2,'not_duplicate')",
          [other, hidden.candidate],
          /permission/i,
        );
        expect((await read(linked.candidate)).blocked).toBe("linked");
        const preview = await read(merge.candidate);
        expect(preview.fields).toEqual(["job_title"]);
        expect(await apply(merge.candidate, [])).toBe(false);
        expect(await apply(merge.candidate, preview.revision)).toBe(true);
        expect(await apply(merge.candidate, preview.revision)).toBe(false);

        await db.query("set local role authenticated");
        await db.query("select set_config('request.jwt.claims',$1,true)", [
          JSON.stringify({ sub: manager, role: "authenticated", aal: "aal2" }),
        ]);
        await expectDbError(
          db,
          "select public.workspace_lead_merge_preview($1,$2)",
          [org, foreign.candidate],
          /permission/i,
        );

        await db.query("reset role");
        const {
          rows: [outgoing],
        } = await db.query("select deleted_at,archived_at,job_title from public.leads where id=$1", [merge.source]);
        const {
          rows: [retained],
        } = await db.query("select owner_id,job_title,deleted_at from public.leads where id=$1", [merge.target]);
        expect(outgoing).toMatchObject({
          deleted_at: expect.any(Date),
          archived_at: expect.any(Date),
          job_title: "Research",
        });
        expect(retained).toEqual({ owner_id: actor, job_title: "Research", deleted_at: null });
        expect((await db.query("select lead_id from public.notes where lead_id=$1", [linked.source])).rows).toEqual([
          { lead_id: linked.source },
        ]);
        expect(
          (
            await db.query(
              "select actor_id from public.audit_logs where action='duplicate.merge_into_match' and entity_id=$1",
              [merge.source],
            )
          ).rows,
        ).toEqual([{ actor_id: actor }]);

        await db.query(
          `
      insert into public.field_permissions(organization_id,role_id,entity,field,access)
      select organization_id,role_id,'lead','phone','hidden' from public.organization_memberships where organization_id=$1 and user_id=$2
      on conflict(role_id,entity,field) do update set access='hidden'
    `,
          [org, actor],
        );
        await db.query("set local role authenticated");
        await db.query("select set_config('request.jwt.claims',$1,true)", [
          JSON.stringify({ sub: actor, role: "authenticated", aal: "aal2" }),
        ]);
        expect((await read(hidden.candidate)).blocked).toBe("fields");
        expect(await apply(hidden.candidate, [])).toBe(false);
        const { rows } = await db.query(
          "select reasons,score from public.workspace_lead_duplicate_candidates($1) where id=$2",
          [org, hidden.candidate],
        );
        expect(rows).toEqual([{ reasons: [], score: null }]);
      },
    );
  });
});
