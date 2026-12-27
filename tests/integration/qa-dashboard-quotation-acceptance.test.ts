import { afterAll, describe, expect, it } from "vitest";
import { closePool, orgId, TEST_DATABASE_URL, withSetup } from "./db-helpers";

const url = TEST_DATABASE_URL ? new URL(TEST_DATABASE_URL) : null;
const enabled =
  process.env.E2E_LOCAL_AUTH_QA === "1" &&
  url?.hostname === "127.0.0.1" &&
  url.port === "55422" &&
  url.pathname === "/postgres" &&
  !url.search;
afterAll(closePool);

describe.skipIf(!enabled)("isolated quotation acceptance dashboard metric", () => {
  it("counts customer acceptance in the selected period, not internal approval or a deal win", async () => {
    const org = await orgId("falcon-interiors");
    let quote: { id: string; current_version_id: string; deal_id: string };
    await withSetup(
      async (db) => {
        const fixtures = await db.query(
          `select q.id, q.current_version_id, q.deal_id
           from public.quotations q join public.deals d on d.id=q.deal_id
           where q.organization_id=$1 and d.organization_id=$1 and q.deleted_at is null
             and d.deleted_at is null and q.internal_status='approved'
             and q.customer_status='sent' and d.status='open'`,
          [org],
        );
        expect(fixtures.rows).toHaveLength(1);
        quote = fixtures.rows[0]!;
      },
      { email: "owner@falcon.dev", aal: "aal2" },
      async (db) => {
        const dashboard = async (from: string, to: string) =>
          (await db.query(`select public.crm_dashboard($1, ${from}, ${to}) as result`, [org])).rows[0]!.result;
        const before = await dashboard("now()-interval '7 days'", "now()+interval '1 minute'");
        const historical = await dashboard("now()-interval '30 days'", "now()-interval '8 days'");
        expect(before.quotations.accepted_in_period).toBe(0);
        expect(before.quotations.awaiting_customer).toBeGreaterThan(0);
        await db.query("select public.workspace_record_quotation_response($1,$2,$3,$4,$5)", [
          org,
          quote.id,
          quote.current_version_id,
          "accepted",
          null,
        ]);
        const after = await dashboard("now()-interval '7 days'", "now()+interval '1 minute'");
        const afterHistorical = await dashboard("now()-interval '30 days'", "now()-interval '8 days'");
        expect(after.quotations.accepted_in_period).toBe(before.quotations.accepted_in_period + 1);
        expect(afterHistorical.quotations.accepted_in_period).toBe(historical.quotations.accepted_in_period);
        expect(after.deals.active).toBe(before.deals.active);
        expect(after.deals.won).toBe(before.deals.won);
        await db.query("reset role");
        const exact = (
          await db.query(
            "select q.internal_status, q.customer_status, d.status as deal_status from public.quotations q join public.deals d on d.id=q.deal_id where q.id=$1 and q.organization_id=$2 and d.id=$3",
            [quote.id, org, quote.deal_id],
          )
        ).rows[0];
        expect(exact).toEqual({ internal_status: "approved", customer_status: "accepted", deal_status: "open" });
      },
    );
  });
});
