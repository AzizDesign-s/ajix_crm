import { randomUUID } from "node:crypto";
import pg from "pg";
import { describe, expect, it } from "vitest";
import { expectDbError } from "./db-helpers";

const enabled = process.env.AJIX_DISPOSABLE_BILLING_TEST === "1";

function disposableUrl() {
  const url = new URL(process.env.TEST_DATABASE_URL ?? "");
  if (
    !["postgres:", "postgresql:"].includes(url.protocol) ||
    !["localhost", "127.0.0.1", "[::1]"].includes(url.hostname) ||
    url.search ||
    !url.pathname.slice(1)
  ) {
    throw new Error("Disposable billing tests require an explicit loopback PostgreSQL database URL without overrides");
  }
  return url.href;
}

describe.skipIf(!enabled)("disposable billing lifecycle", () => {
  it("reconciles a sent invoice and protects the recorded payment, while allowing a clean void", async () => {
    const pool = new pg.Pool({ connectionString: disposableUrl(), max: 1 });
    const db = await pool.connect().catch(async (error) => {
      await pool.end();
      throw error;
    });
    try {
      await db.query("begin");
      await db.query("set local statement_timeout = '8s'");
      const actor = (
        await db.query<{ user_id: string }>(
          "select u.user_id from public.platform_users u join public.platform_roles r on r.id=u.role_id where r.key='super_admin' and u.status='active' order by u.user_id limit 1",
        )
      ).rows[0]?.user_id;
      if (!actor) throw new Error("A seeded local Super Admin is required");
      const org = (
        await db.query<{ id: string }>(
          "insert into public.organizations(name,slug) values ('Disposable billing fixture',$1) returning id",
          ["billing-disposable-" + randomUUID()],
        )
      ).rows[0]!.id;
      await db.query("set local role authenticated");
      await db.query("select set_config('request.jwt.claims',$1,true)", [
        JSON.stringify({ sub: actor, role: "authenticated", aal: "aal2" }),
      ]);
      const draft = {
        organization_id: org,
        currency: "AED",
        issue: false,
        items: [{ description: "Disposable test line", quantity: 2, unit_price: 50, discount_amount: 0, tax_rate: 5 }],
      };
      const save = async () =>
        (await db.query<{ id: string }>("select public.save_invoice($1::jsonb) id", [draft])).rows[0]!.id;
      const invoice = async (id: string) =>
        (
          await db.query(
            "select status,total::text,amount_paid::text,credit_total::text,balance_due::text,issued_at,void_reason from public.billing_invoices where id=$1",
            [id],
          )
        ).rows[0];
      const id = await save();
      expect(await invoice(id)).toMatchObject({
        status: "draft",
        total: "105.00",
        balance_due: "105.00",
        issued_at: null,
      });
      await db.query("select public.set_invoice_status($1,'issue')", [id]);
      expect(await invoice(id)).toMatchObject({ status: "issued", issued_at: expect.any(Date) });
      await db.query(
        "select public.record_invoice_payment($1,40,'bank_transfer','disposable-test-only',current_date)",
        [id],
      );
      expect(await invoice(id)).toMatchObject({ status: "partially_paid", amount_paid: "40.00", balance_due: "65.00" });
      await db.query("select public.add_invoice_credit($1,65,'Disposable test credit')", [id]);
      expect(await invoice(id)).toMatchObject({
        status: "paid",
        total: "105.00",
        amount_paid: "40.00",
        credit_total: "65.00",
        balance_due: "0.00",
      });
      const {
        rows: [ledger],
      } = await db.query(
        "select (select sum(amount)::text from public.billing_payments where invoice_id=$1) payments, (select sum(amount)::text from public.billing_credit_adjustments where invoice_id=$1) credits",
        [id],
      );
      expect(ledger).toEqual({ payments: "40.00", credits: "65.00" });
      await expectDbError(
        db,
        "select public.set_invoice_status($1,'void','Disposable negative check')",
        [id],
        /cannot be voided|payments/i,
      );
      expect(await invoice(id)).toMatchObject({ status: "paid", amount_paid: "40.00", credit_total: "65.00" });

      const clean = await save();
      await db.query("select public.set_invoice_status($1,'issue')", [clean]);
      await db.query("select public.set_invoice_status($1,'void','Disposable void check')", [clean]);
      expect(await invoice(clean)).toMatchObject({
        status: "void",
        amount_paid: "0.00",
        credit_total: "0.00",
        void_reason: "Disposable void check",
      });
    } finally {
      try {
        await db.query("rollback");
      } finally {
        db.release();
        await pool.end();
      }
    }
  });
});
