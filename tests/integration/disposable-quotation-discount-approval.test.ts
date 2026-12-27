import { afterAll, describe, expect, it } from "vitest";
import { closePool, expectDbError, orgId, TEST_DATABASE_URL, withSetup } from "./db-helpers";
const url = TEST_DATABASE_URL ? new URL(TEST_DATABASE_URL) : null;
const enabled =
  process.env.AJIX_DISPOSABLE_DISCOUNT_APPROVAL === "1" &&
  url?.hostname === "127.0.0.1" &&
  url.port === "55439" &&
  url.pathname === "/ajix_discount_approval_qa" &&
  !url.search;
afterAll(closePool);
describe.skipIf(!enabled)("workspace discount approval rule", () => {
  it("preserves defaults and sends exact threshold discounts into existing approval without self-approval", async () => {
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
        const make = async (d: string) =>
          (
            await db.query("select public.create_quotation($1,$2) id", [
              org,
              {
                title: "Synthetic discount policy quote",
                currency: "AED",
                items: [
                  {
                    name: "QA",
                    item_type: "custom",
                    quantity: 1,
                    unit: "unit",
                    unit_price: "10.25",
                    tax_category: "standard",
                    tax_rate: 0,
                    discount_percent: d,
                  },
                ],
              },
            ])
          ).rows[0].id;
        const submit = async (q: string) =>
          (await db.query("select public.submit_quotation($1) state", [q])).rows[0].state;
        const set = "select public.workspace_save_discount_approval_threshold($1,$2)";
        expect(await submit(await make("80"))).toBe("approved");
        await expectDbError(db, set, [foreign, "15.25"], /permission/i);
        await expectDbError(db, set, [org, "15.255"], /invalid/i);
        await db.query(set, [org, "15.25"]);
        expect(await submit(await make("15.24"))).toBe("approved");
        const q = await make("15.25");
        expect(await submit(q)).toBe("pending_approval");
        expect(
          (await db.query("select approval_required,customer_status from public.quotations where id=$1", [q])).rows[0],
        ).toEqual({ approval_required: false, customer_status: "not_sent" });
        await expectDbError(db, "select public.decide_quotation($1,'approved',null)", [q], /prepared or submitted/i);
        await db.query(set, [org, null]);
        expect(await submit(await make("90"))).toBe("approved");
      },
    );
  });
});
