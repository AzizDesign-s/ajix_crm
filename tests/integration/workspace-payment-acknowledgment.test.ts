import { afterAll, describe, expect, it } from "vitest";
import { closePool, expectDbError, orgId, TEST_DATABASE_URL, userId, withSetup } from "./db-helpers";
const url = TEST_DATABASE_URL ? new URL(TEST_DATABASE_URL) : null;
const enabled = Boolean(
  url && url.hostname === "127.0.0.1" && !url.search && url.pathname === "/ajix_payment_acknowledgment_qa",
);
afterAll(closePool);
describe.skipIf(!enabled)("workspace acknowledgments for manually matched recorded payments", () => {
  it("rejects unmatched and unauthorized receipts and projects only safe fields without mutating settlement", async () => {
    const org = await orgId("falcon-interiors"),
      other = await orgId("oasis-realty"),
      owner = await userId("owner@falcon.dev"),
      peer = await userId("owner@oasis.dev"),
      member = await userId("sara@falcon.dev");
    await withSetup(
      async () => {},
      { email: "admin@ajix.dev", aal: "aal2" },
      async (db) => {
        const p = {
          organization_id: org,
          currency: "AED",
          issue: false,
          items: [{ description: "Synthetic line", quantity: 1, unit_price: 200, discount_amount: 0, tax_rate: 0 }],
        };
        const inv = (await db.query("select public.save_invoice($1::jsonb) id", [p])).rows[0].id;
        await db.query("select public.set_invoice_status($1,'issue')", [inv]);
        await db.query(
          "select public.record_invoice_payment($1,50,'bank_transfer','private-payment-reference',current_date)",
          [inv],
        );
        await db.query(
          "select public.record_invoice_payment($1,25,'bank_transfer','second-private-reference',current_date)",
          [inv],
        );
        const snapshot = async () =>
          (
            await db.query(
              "select invoice_number,amount_paid::text,credit_total::text,balance_due::text from public.billing_invoices where id=$1",
              [inv],
            )
          ).rows[0];
        const before = await snapshot();
        const matched = (
          await db.query("select id,paid_on::text from public.billing_payments where invoice_id=$1 and amount=50", [
            inv,
          ])
        ).rows[0];
        const unmatched = (
          await db.query("select id from public.billing_payments where invoice_id=$1 and amount=25", [inv])
        ).rows[0].id;
        expect(
          (
            await db.query(
              "select public.confirm_platform_payment_reconciliation($1,'AED',50,$2,'private-account','PRIVATE-LINE') v",
              [before.invoice_number, matched.paid_on],
            )
          ).rows[0].v,
        ).toBe("confirmed");
        const actor = async (id: string) => {
          await db.query("set local role authenticated");
          await db.query("select set_config('request.jwt.claims',$1,true)", [
            JSON.stringify({ sub: id, role: "authenticated", aal: "aal1" }),
          ]);
        };
        const lookup = "select public.workspace_payment_acknowledgment($1,$2) v";
        const list = "select public.workspace_reconciled_payment_ids($1,$2,$3) v";
        await actor(owner);
        expect((await db.query(list, [org, inv, [unmatched, matched.id]])).rows[0].v).toEqual([matched.id]);
        expect((await db.query(lookup, [org, unmatched])).rows[0].v).toBeNull();
        const value = (await db.query(lookup, [org, matched.id])).rows[0].v;
        expect(value).toEqual({
          organization: expect.any(String),
          invoice_number: before.invoice_number,
          currency: "AED",
          amount: "50.00",
          paid_on: matched.paid_on,
        });
        expect(JSON.stringify(value)).not.toMatch(/private-account|PRIVATE-LINE|private-payment-reference/i);
        await expectDbError(db, "select * from private.platform_payment_reconciliations", [], /permission/i);
        await expectDbError(db, lookup, [other, matched.id], /forbidden|denied|permission/i);
        await expectDbError(db, list, [org, inv, Array(101).fill(matched.id)], /invalid/i);
        expect(await snapshot()).toEqual(before);
        await actor(peer);
        await expectDbError(db, lookup, [org, matched.id], /forbidden|denied|permission/i);
        expect((await db.query(lookup, [other, matched.id])).rows[0].v).toBeNull();
        await actor(member);
        await expectDbError(db, lookup, [org, matched.id], /forbidden|denied|permission/i);
        await db.query("reset role");
        await db.query("set local role anon");
        await expectDbError(db, lookup, [org, matched.id], /permission/i);
      },
    );
  });
});
