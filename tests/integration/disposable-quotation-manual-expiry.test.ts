import { afterAll, describe, expect, it } from "vitest";
import { closePool, expectDbError, orgId, TEST_DATABASE_URL, withSetup } from "./db-helpers";
const url = TEST_DATABASE_URL ? new URL(TEST_DATABASE_URL) : null;
const enabled =
  process.env.AJIX_DISPOSABLE_QUOTE_EXPIRY === "1" &&
  url?.hostname === "127.0.0.1" &&
  url.port === "55439" &&
  url.pathname === "/ajix_quote_expiry_qa" &&
  !url.search;
afterAll(closePool);
describe.skipIf(!enabled)("versioned manual quotation expiry", () => {
  it("expires only the due sent current version without touching internal approval", async () => {
    const org = await orgId("falcon-interiors"),
      foreign = await orgId("oasis-realty");
    await withSetup(
      async (db) => {
        await db.query(
          "update public.organization_settings set quotation_settings=quotation_settings||'{\"approval_required\":false}'::jsonb where organization_id=$1",
          [org],
        );
      },
      { email: "owner@falcon.dev" },
      async (db) => {
        const make = async (issue: string, days: number) => {
          const q = (
            await db.query("select public.create_quotation($1,$2) id", [
              org,
              {
                title: "Disposable expiry test",
                currency: "AED",
                issue_date: issue,
                validity_days: days,
                items: [
                  {
                    name: "QA",
                    item_type: "custom",
                    quantity: 1,
                    unit: "unit",
                    unit_price: "10.25",
                    tax_category: "standard",
                    tax_rate: 0,
                  },
                ],
              },
            ])
          ).rows[0].id;
          const v = (await db.query("select current_version_id from public.quotations where id=$1", [q])).rows[0]
            .current_version_id;
          await db.query("select public.submit_quotation($1)", [q]);
          return { q, v };
        };
        const exp = "select public.workspace_expire_quotation_version($1,$2,$3)";
        const old = await make("2020-01-01", 1);
        await expectDbError(db, exp, [org, old.q, old.v], /only sent/i);
        await db.query("select public.mark_quotation_sent($1,'manual')", [old.q]);
        await expectDbError(db, exp, [foreign, old.q, old.v], /permission/i);
        await expectDbError(db, exp, [org, old.q, old.q], /current approved version/i);
        const localToday = (
          await db.query("select ((statement_timestamp() at time zone 'Asia/Dubai')::date - 1)::text d")
        ).rows[0].d;
        const current = await make(localToday, 1);
        await db.query("select public.mark_quotation_sent($1,'manual')", [current.q]);
        await expectDbError(db, exp, [org, current.q, current.v], /still valid/i);
        await db.query(exp, [org, old.q, old.v]);
        await db.query(exp, [org, old.q, old.v]);
        expect(
          (
            await db.query(
              "select internal_status,customer_status,current_version_id from public.quotations where id=$1",
              [old.q],
            )
          ).rows[0],
        ).toEqual({ internal_status: "approved", customer_status: "expired", current_version_id: old.v });
        expect(
          (
            await db.query(
              "select event,channel from public.quotation_responses where quotation_id=$1 and version_id=$2 and event='expired'",
              [old.q, old.v],
            )
          ).rows,
        ).toEqual([{ event: "expired", channel: "manual" }]);
      },
    );
  });
});
