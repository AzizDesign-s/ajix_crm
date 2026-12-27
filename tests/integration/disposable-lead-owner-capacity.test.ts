import { afterAll, describe, expect, it } from "vitest";
import { closePool, expectDbError, orgId, TEST_DATABASE_URL, userId, withSetup } from "./db-helpers";
const url = TEST_DATABASE_URL ? new URL(TEST_DATABASE_URL) : null;
const enabled =
  process.env.AJIX_DISPOSABLE_LEAD_CAPACITY === "1" &&
  url?.hostname === "127.0.0.1" &&
  url.port === "55439" &&
  url.pathname === "/ajix_lead_capacity_qa" &&
  !url.search;
afterAll(closePool);
describe.skipIf(!enabled)("per-employee assignment cap", () => {
  it("blocks capped recipients in both methods and invalidates prior previews", async () => {
    const org = await orgId("falcon-interiors"),
      other = await orgId("oasis-realty"),
      admin = await userId("owner@falcon.dev"),
      manager = await userId("manager@falcon.dev"),
      foreign = await userId("owner@oasis.dev");
    let lead: string;
    await withSetup(
      async (db) => {
        const stage = (
          await db.query("select id from public.lead_statuses where organization_id=$1 and category='open' limit 1", [
            org,
          ])
        ).rows[0].id;
        const candidates = (
          await db.query(
            "select user_id from public.organization_memberships where organization_id=$1 and status='active' and license_key='full'",
            [org],
          )
        ).rows;
        for (const c of candidates)
          await db.query(
            "insert into public.leads(organization_id,status_id,first_name,owner_id) values($1,$2,'Synthetic existing workload',$3)",
            [org, stage, c.user_id],
          );
        lead = (
          await db.query(
            "insert into public.leads(organization_id,status_id,first_name) values($1,$2,'Synthetic unassigned lead') returning id",
            [org, stage],
          )
        ).rows[0].id;
      },
      { email: "owner@falcon.dev", aal: "aal2" },
      async (db) => {
        const change = "select public.workspace_set_lead_owner_capacity($1,$2,$3) data";
        const preview = async (mode: "round_robin" | "assignment", ceiling = 500) =>
          (
            await db.query(
              mode === "assignment"
                ? "select public.preview_workspace_lead_assignment($1,$2,$3) data"
                : "select public.preview_workspace_lead_round_robin($1,$2,$3) data",
              [org, lead, ceiling],
            )
          ).rows[0].data;
        const a = await preview("assignment"),
          r = await preview("round_robin");
        expect(a.status).toBe("suggested");
        expect(r.status).toBe("suggested");
        const claims = async (sub: string, aal: string) =>
          db.query("select set_config('request.jwt.claims',$1,true)", [
            JSON.stringify({ sub, role: "authenticated", aal }),
          ]);
        await claims(admin, "aal1");
        await expectDbError(db, change, [org, a.candidate_id, 1], /permission/i);
        await claims(manager, "aal2");
        await expectDbError(db, change, [org, a.candidate_id, 1], /permission/i);
        await claims(admin, "aal2");
        await expectDbError(db, change, [org, foreign, 1], /permission/i);
        await expectDbError(db, change, [other, foreign, 1], /permission/i);
        for (const id of new Set([a.candidate_id, r.candidate_id]))
          expect((await db.query(change, [org, id, 1])).rows[0].data).toBe("saved");
        expect((await db.query(change, [org, a.candidate_id, 1])).rows[0].data).toBe("unchanged");
        for (const [old, command] of [
          [a, "confirm_workspace_lead_suggestion"],
          [r, "confirm_workspace_lead_round_robin"],
        ] as const) {
          expect(
            (
              await db.query("select public." + command + "($1,$2,$3,$4,500,$5) data", [
                org,
                lead,
                old.source_owner,
                old.candidate_id,
                old.generation,
              ])
            ).rows[0].data,
          ).toBe("stale");
        }
        const excluded = [a.candidate_id, r.candidate_id];
        for (const mode of ["assignment", "round_robin"] as const) {
          const next = await preview(mode);
          expect(excluded).not.toContain(next.candidate_id);
          expect((await preview(mode, 1)).status).toBe("no_candidate");
        }
        await expectDbError(db, "select capacity from private.workspace_lead_owner_capacity", [], /permission/i);
        expect((await db.query(change, [org, a.candidate_id, null])).rows[0].data).toBe("saved");
      },
    );
  });
});
