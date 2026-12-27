import { afterAll, describe, expect, it } from "vitest";
import { closePool, expectDbError, orgId, TEST_DATABASE_URL, userId, withSetup } from "./db-helpers";
const target = TEST_DATABASE_URL ? new URL(TEST_DATABASE_URL) : null;
const enabled =
  process.env.AJIX_DISPOSABLE_LEAD_QUALIFICATION === "1" &&
  target?.hostname === "127.0.0.1" &&
  target.port === "55439" &&
  target.pathname === "/ajix_lead_qualification_qa" &&
  !target.search;
afterAll(closePool);
describe.skipIf(!enabled)("workspace Lead reason workflow", () => {
  it("captures configured reasons with scoped transitions and preserves snapshots after reopening", async () => {
    const org = await orgId("falcon-interiors"),
      foreign = await orgId("oasis-realty");
    const sara = await userId("sara@falcon.dev"),
      rahul = await userId("rahul@falcon.dev");
    let current = "",
      unqualified = "",
      qualified = "",
      converted = "",
      lead = "",
      peer = "";
    await withSetup(
      async (db) => {
        const rows = (
          await db.query<{ id: string; category: string }>(
            `
         select distinct on(category) id,category from public.lead_statuses where organization_id=$1
           and is_active order by category,is_default desc
       `,
            [org],
          )
        ).rows;
        current = rows.find((r) => r.category === "open")?.id ?? "";
        unqualified = rows.find((r) => r.category === "unqualified")?.id ?? "";
        qualified = rows.find((r) => r.category === "qualified")?.id ?? "";
        converted = rows.find((r) => r.category === "converted")?.id ?? "";
        if (!current || !unqualified || !qualified || !converted) throw Error("Synthetic status fixtures missing");
        const seeded = await db.query<{ id: string }>(
          "insert into public.leads(organization_id,owner_id,first_name,status_id) values($1,$2,'QA own',$4),($1,$3,'QA peer',$4) returning id",
          [org, sara, rahul, current],
        );
        lead = seeded.rows[0]?.id ?? "";
        peer = seeded.rows[1]?.id ?? "";
        if (!lead || !peer) throw Error("Synthetic records missing");
      },
      { email: "owner@falcon.dev" },
      async (db) => {
        const custom = (
          await db.query(
            "select public.workspace_manage_lead_reason($1,null,true,'Not servicing location','Outside location') as saved",
            [org],
          )
        ).rows[0]?.saved;
        expect(custom).toBe(true);
        const catalog = await db.query("select public.workspace_lead_reasons($1,true) as reasons", [org]);
        const reason = catalog.rows[0]?.reasons.find(
          (r: { label_en: string }) => r.label_en === "Not servicing location",
        )?.reason_key;
        if (!reason) throw Error("Reason fixture missing");
        const login = async (user: string) => {
          await db.query("set local role authenticated");
          await db.query("select set_config('request.jwt.claims',$1,true)", [
            JSON.stringify({ sub: user, role: "authenticated", aal: "aal2" }),
          ]);
        };
        const move = async (id: string, from: string, to: string, why?: string) =>
          (
            await db.query("select public.workspace_move_lead_status($1,$2,$3,$4,$5,'ar') as moved", [
              org,
              id,
              from,
              to,
              why ?? null,
            ])
          ).rows[0]?.moved;
        await login(sara);
        await expectDbError(
          db,
          "select public.workspace_manage_lead_reason($1,null,true,'New','New')",
          [org],
          /permission/i,
        );
        await expectDbError(
          db,
          "select public.workspace_move_lead_status($1,$2,$3,$4)",
          [org, lead, current, unqualified],
          /active disqualification reason/i,
        );
        await expectDbError(
          db,
          "update public.leads set status_id=$1 where id=$2",
          [unqualified, lead],
          /choose a disqualification reason/i,
        );
        await expectDbError(
          db,
          "select public.workspace_move_lead_status($1,$2,$3,$4,$5)",
          [foreign, lead, current, unqualified, reason],
          /permission/i,
        );
        expect(await move(peer, current, unqualified, reason)).toBe(false);
        expect(await move(lead, qualified, unqualified, reason)).toBe(false);
        expect(await move(lead, current, converted)).toBe(false);
        expect(await move(lead, current, unqualified, reason)).toBe(true);
        expect(await move(lead, unqualified, qualified)).toBe(true);
        await db.query("reset role");
        const row = (
          await db.query(
            "select status_id,disqualified_reason,qualified_at,converted_at from public.leads where id=$1",
            [lead],
          )
        ).rows[0];
        expect(row).toMatchObject({
          status_id: qualified,
          disqualified_reason: "Outside location",
          qualified_at: expect.any(Date),
          converted_at: null,
        });
        const audit = (
          await db.query(
            "select actor_id,changes from public.audit_logs where entity_id=$1 and action='lead.disqualified'",
            [lead],
          )
        ).rows[0];
        expect(audit).toMatchObject({ actor_id: sara, changes: { reason_key: reason } });
        await db.query("update private.workspace_lead_reasons set active=false where organization_id=$1 and id=$2", [
          org,
          reason,
        ]);
        await login(sara);
        await expectDbError(
          db,
          "select public.workspace_move_lead_status($1,$2,$3,$4,$5)",
          [org, lead, qualified, unqualified, reason],
          /active disqualification reason/i,
        );
      },
    );
  });
});
