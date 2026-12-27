import { afterAll, describe, expect, it } from "vitest";
import { closePool, expectDbError, orgId, TEST_DATABASE_URL, withSetup } from "./db-helpers";
const url = TEST_DATABASE_URL ? new URL(TEST_DATABASE_URL) : null;
const enabled =
  process.env.AJIX_DISPOSABLE_QUOTE_RESPONSE === "1" &&
  url?.hostname === "127.0.0.1" &&
  url.port === "55439" &&
  url.pathname === "/ajix_quote_response_qa" &&
  !url.search;
afterAll(closePool);
describe.skipIf(!enabled)("versioned manual quotation reply", () => {
  it("records a single customer revision request independently from approval and never changes the version", async () => {
    const org = await orgId("falcon-interiors"),
      other = await orgId("oasis-realty");
    await withSetup(
      async (db) => {
        await db.query(
          "update public.organization_settings set quotation_settings=quotation_settings||'{\"approval_required\":false}'::jsonb where organization_id=$1",
          [org],
        );
      },
      { email: "owner@falcon.dev" },
      async (db) => {
        const quote = (
          await db.query("select public.create_quotation($1,$2) id", [
            org,
            {
              title: "Disposable manual customer reply",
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
                },
              ],
            },
          ])
        ).rows[0].id;
        const status = async () =>
          (
            await db.query(
              "select internal_status,customer_status,current_version_id from public.quotations where id=$1",
              [quote],
            )
          ).rows[0];
        const original = await status();
        const version = original.current_version_id;
        const reply = "select public.workspace_record_quotation_response($1,$2,$3,$4,$5)";
        await expectDbError(db, reply, [org, quote, version, "revision_requested", null], /current approved and sent/i);
        await db.query("select public.submit_quotation($1)", [quote]);
        await db.query("select public.mark_quotation_sent($1,'manual')", [quote]);
        await expectDbError(db, reply, [other, quote, version, "revision_requested", null], /permission/i);
        await expectDbError(db, reply, [org, quote, quote, "revision_requested", null], /current approved and sent/i);
        await db.query(reply, [org, quote, version, "revision_requested", "Change the quantity"]);
        await db.query(reply, [org, quote, version, "revision_requested", "Duplicate"]);
        expect(await status()).toEqual({
          internal_status: "approved",
          customer_status: "sent",
          current_version_id: version,
        });
        const history = (
          await db.query(
            "select event,notes,channel from public.quotation_responses where quotation_id=$1 and version_id=$2 and event='revision_requested'",
            [quote, version],
          )
        ).rows;
        expect(history).toEqual([{ event: "revision_requested", notes: "Change the quantity", channel: "manual" }]);
        await db.query(reply, [org, quote, version, "accepted", null]);
        expect(await status()).toEqual({
          internal_status: "approved",
          customer_status: "accepted",
          current_version_id: version,
        });
        await expectDbError(db, reply, [org, quote, version, "declined", null], /current approved and sent/i);
      },
    );
  });
});
