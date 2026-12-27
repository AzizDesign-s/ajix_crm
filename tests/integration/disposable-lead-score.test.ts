import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { closePool, expectDbError, orgId, userId, withSetup, TEST_DATABASE_URL } from "./db-helpers";
const url = TEST_DATABASE_URL ? new URL(TEST_DATABASE_URL) : null;
afterAll(closePool);
describe.skipIf(
  !url ||
    url.hostname !== "127.0.0.1" ||
    url.port !== "55439" ||
    url.pathname !== "/ajix_lead_scoring_20261223_qa" ||
    process.env.AJIX_DISPOSABLE_LEAD_SCORE !== "1",
)("manual scoring", () => {
  it("requires explicit rules, previews only visible criteria, rejects stale/forged previews and applies only score", async () => {
    const org = await orgId("falcon-interiors"),
      other = await orgId("oasis-realty"),
      owner = await userId("owner@falcon.dev"),
      sara = await userId("sara@falcon.dev");
    const lead = randomUUID(),
      peer = randomUUID();
    let role: string;
    await withSetup(
      async (db) => {
        role = (
          await db.query("select role_id from organization_memberships where organization_id=$1 and user_id=$2", [
            org,
            sara,
          ])
        ).rows[0].role_id;
        const status = (
          await db.query(
            "select id from lead_statuses where organization_id=$1 and category='qualified' and is_active limit 1",
            [org],
          )
        ).rows[0].id;
        await db.query(
          "insert into leads(id,organization_id,owner_id,status_id,first_name,priority,next_follow_up_at,score) values($1,$2,$3,$4,'QA score','high',now(),11),($5,$2,$6,$4,'QA peer','low',null,12)",
          [lead, org, sara, status, peer, owner],
        );
      },
      { email: "owner@falcon.dev", aal: "aal2" },
      async (db) => {
        const config = async () => (await db.query("select public.workspace_lead_score_rules($1) d", [org])).rows[0].d;
        const save = async (revision: string, q: number, p: number, f: number) =>
          (await db.query("select public.workspace_set_lead_score_rules($1,$2,$3,$4,$5) d", [org, revision, q, p, f]))
            .rows[0].d;
        const preview = async (id = lead, tenant = org) =>
          (await db.query("select public.workspace_lead_score_preview($1,$2) d", [tenant, id])).rows[0].d;
        const apply = async (snapshot: unknown) =>
          (
            await db.query("select public.workspace_apply_lead_score($1,$2,$3) d", [
              org,
              lead,
              JSON.stringify(snapshot),
            ])
          ).rows[0].d;
        expect(await config()).toEqual({ qualified: 0, priority: 0, follow_up: 0, revision: "0" });
        expect(await preview()).toEqual({ configured: false });
        await expectDbError(db, "select public.workspace_set_lead_score_rules($1,0,60,60,0)", [org], /invalid score/i);
        expect(await save("0", 40, 30, 20)).toBe("saved");
        expect(await save("0", 10, 10, 10)).toBe("conflict");
        const first = (await preview()).snapshot;
        expect(first).toMatchObject({
          current: 11,
          suggested: 90,
          criteria: [
            { key: "qualified", weight: 40, earned: 40 },
            { key: "priority", weight: 30, earned: 30 },
            { key: "follow_up", weight: 20, earned: 20 },
          ],
        });
        expect((await db.query("select score from leads where id=$1", [lead])).rows[0].score).toBe(11);
        expect(await apply({ ...first, suggested: 100 })).toBe("conflict");
        expect(await save("1", 30, 20, 10)).toBe("saved");
        expect(await apply(first)).toBe("conflict");
        const updated = (await preview()).snapshot;
        await db.query("update leads set priority='medium' where id=$1", [lead]);
        expect(await apply(updated)).toBe("conflict");
        const final = (await preview()).snapshot;
        expect(final.suggested).toBe(40);
        expect(await apply(final)).toBe("saved");
        expect(
          (await db.query("select score,first_name,owner_id,priority from leads where id=$1", [lead])).rows[0],
        ).toMatchObject({ score: 40, first_name: "QA score", owner_id: sara, priority: "medium" });
        expect(await preview(lead, other)).toBeNull();
        await db.query("reset role");
        await db.query(
          "insert into field_permissions(organization_id,role_id,entity,field,access) values($1,$2,'lead','priority','hidden') on conflict(role_id,entity,field) do update set access='hidden'",
          [org, role],
        );
        await db.query("set local role authenticated");
        await db.query("select set_config('request.jwt.claims',$1,true)", [
          JSON.stringify({ sub: sara, role: "authenticated", aal: "aal2" }),
        ]);
        expect(await preview()).toBeNull();
        expect(await preview(peer)).toBeNull();
        await expectDbError(
          db,
          "select public.workspace_apply_lead_score($1,$2,$3)",
          [org, lead, JSON.stringify(final)],
          /permission/i,
        );
        await expectDbError(db, "select public.workspace_set_lead_score_rules($1,2,10,0,0)", [org], /permission/i);
      },
    );
  });
});
