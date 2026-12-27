import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { closePool, expectDbError, orgId, TEST_DATABASE_URL, userId, withSetup } from "./db-helpers";

const target = TEST_DATABASE_URL ? new URL(TEST_DATABASE_URL) : null;
afterAll(closePool);
describe.skipIf(
  !target ||
    target.hostname !== "127.0.0.1" ||
    target.port !== "55439" ||
    !["/ajix_loss_reason_report_qa", "/ajix_hidden_source_report_qa"].includes(target.pathname) ||
    Boolean(target.search),
)("Won/Lost report field scope", () => {
  for (const access of ["read", "hidden"] as const) {
    it(`applies a saved ${access} loss-reason rule to the report without blocking another report`, async () => {
      const org = await orgId("falcon-interiors"),
        foreign = await orgId("oasis-realty");
      const owner = await userId("owner@falcon.dev"),
        actor = await userId("sara@falcon.dev");
      const deal = randomUUID(),
        label = "QA synthetic restricted loss reason";
      await withSetup(
        async (db) => {
          await db.query(
            "insert into public.role_permissions(organization_id,role_id,permission_key,scope) select m.organization_id,m.role_id,p.key,'own'::public.record_scope from public.organization_memberships m cross join unnest(array['deals.read','reports.read']) p(key) where m.organization_id=$1 and m.user_id=$2 on conflict(role_id,permission_key) do update set scope=excluded.scope",
            [org, actor],
          );
          const role = (
            await db.query(
              "select role_id from public.organization_memberships where organization_id=$1 and user_id=$2",
              [org, actor],
            )
          ).rows[0].role_id;
          // Exercise the real authorized admin policy write, not a hand-crafted denial flag.
          await db.query("select set_config('request.jwt.claims',$1,true)", [
            JSON.stringify({ sub: owner, role: "authenticated", aal: "aal2" }),
          ]);
          await db.query("set local role authenticated");
          await db.query("select public.save_field_permissions($1,$2,$3)", [
            org,
            role,
            JSON.stringify([{ entity: "deal", field: "lost_reason", access }]),
          ]);
          await db.query("reset role");
          await db.query("select set_config('request.jwt.claims','',true)");
          await db.query(
            "insert into public.deals(id,organization_id,owner_id,name,pipeline_id,stage_id,status,lost_reason,lost_at) select $1,$2,$3,'QA lost deal',p.id,s.id,'lost',$4,now() from public.pipelines p join public.pipeline_stages s on s.organization_id=p.organization_id and s.pipeline_id=p.id and s.kind='lost' where p.organization_id=$2 limit 1",
            [deal, org, actor, label],
          );
        },
        { email: "sara@falcon.dev" },
        async (db) => {
          const sql = "select public.crm_report($1,$2,now()-interval '1 day',now()+interval '1 day','{}') d";
          const raw = await db.query("select lost_reason from public.deals where organization_id=$1 and id=$2", [
            org,
            deal,
          ]);
          if (access === "hidden") {
            expect(raw.rows).toEqual([]);
            await expectDbError(db, sql, [org, "won_lost"], /permission|cannot view/i);
          } else {
            expect(raw.rows).toEqual([{ lost_reason: label }]);
            expect((await db.query(sql, [org, "won_lost"])).rows[0].d.rows).toContainEqual(
              expect.objectContaining({ label, outcome: "lost" }),
            );
          }
          expect((await db.query(sql, [org, "sales_performance"])).rows[0].d).toMatchObject({
            report: "sales_performance",
          });
          await expectDbError(db, sql, [foreign, "won_lost"], /permission|cannot view/i);
        },
      );
    });
  }
});
