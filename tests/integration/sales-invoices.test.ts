import { randomUUID } from "node:crypto";
import type { PoolClient } from "pg";
import { afterAll, describe, expect, it } from "vitest";
import { closePool, orgId, TEST_DATABASE_URL, userId, withSetup } from "./db-helpers";

afterAll(closePool);

async function as(db: PoolClient, email: string) {
  const sub = await userId(email);
  await db.query("reset role");
  await db.query("select set_config('request.jwt.claims',$1,true)", [
    JSON.stringify({ sub, role: "authenticated", aal: "aal1" }),
  ]);
  await db.query("set local role authenticated");
}
const one = async (db: PoolClient, sql: string, params: unknown[] = []) => (await db.query(sql, params)).rows[0];
/** The call must fail with this text; the transaction goes on afterwards. */
async function refused(call: () => Promise<unknown>, db: PoolClient, text: string) {
  await db.query("savepoint refused");
  const error = await call().then(
    () => null,
    (reason: Error) => reason,
  );
  await db.query("rollback to savepoint refused");
  expect(error?.message ?? "the call succeeded").toContain(text);
}
const line = (price: string, extra = {}) => ({
  name: "Desk",
  item_type: "custom",
  quantity: "3",
  unit: "unit",
  unit_price: price,
  discount_percent: "10",
  tax_category: "standard",
  tax_rate: "5",
  ...extra,
});
const owner = "owner@falcon.dev";

describe.skipIf(!TEST_DATABASE_URL)("invoices for an organization's own customers", () => {
  const people = async (db: PoolClient) =>
    (
      await db.query(
        `select u.email,r.key from public.organization_memberships m join auth.users u on u.id=m.user_id
         join public.organization_roles r on r.id=m.role_id join public.organizations o on o.id=m.organization_id
         where o.slug='falcon-interiors' and m.status='active' and m.license_key='full'`,
      )
    ).rows as { email: string; key: string }[];
  const company = async (db: PoolClient, org: string, holder: string) =>
    (
      await one(
        db,
        `insert into public.companies(organization_id,name,tax_registration_number,addresses,owner_id)
         values($1,'Invoice Test LLC','100000000000003','[{"label":"Primary","line1":"Main"},{"label":"Billing","line1":"Tower 1","city":"Dubai"}]',$2) returning id`,
        [org, await userId(holder)],
      )
    ).id as string;
  const draft = async (db: PoolClient, org: string, buyer: string | null, price = "33.33") =>
    (
      await one(db, "select public.save_sales_invoice($1,null,$2) id", [
        org,
        { title: "Fit out", currency: "AED", company_id: buyer, items: [line(price)] },
      ])
    ).id as string;

  it("calculates, issues, takes payments and keeps an issued invoice unchanged", async () => {
    const org = await orgId("falcon-interiors");
    let buyer = "";
    await withSetup(
      async (db) => {
        buyer = await company(db, org, owner);
      },
      { email: owner },
      async (db) => {
        const id = await draft(db, org, buyer);
        // 3 × 33.33 = 99.99, less 10% (10.00), plus 5% VAT on 89.99 (4.50).
        expect(
          await one(
            db,
            "select status,invoice_number,subtotal,discount_total,tax_total,total,balance_due from public.sales_invoices where id=$1",
            [id],
          ),
        ).toEqual({
          status: "draft",
          invoice_number: null,
          subtotal: "99.99",
          discount_total: "10.00",
          tax_total: "4.50",
          total: "94.49",
          balance_due: "94.49",
        });
        const pay = (amount: string, request = randomUUID()) =>
          db.query("select public.record_sales_payment($1,$2)", [
            id,
            { amount, method: "bank_transfer", request_id: request },
          ]);
        await refused(() => pay("10"), db, "issued invoice");
        const first = (await one(db, "select public.issue_sales_invoice($1) n", [id])).n as string;
        expect(first).toMatch(/^INV-\d{4}-\d{5}$/);
        await refused(() => db.query("select public.issue_sales_invoice($1)", [id]), db, "already issued");
        const parties = (await one(db, "select public.sales_invoice_parties($1) p", [id])).p;
        expect(parties.customer).toMatchObject({ name: "Invoice Test LLC", address: "Tower 1, Dubai" });
        await refused(
          () =>
            db.query("select public.save_sales_invoice($1,$2,$3)", [
              org,
              id,
              { title: "Changed", currency: "AED", items: [line("1")] },
            ]),
          db,
          "can no longer be edited",
        );
        await refused(() => db.query("select public.delete_sales_invoice_draft($1)", [id]), db, "Cancel it");
        await refused(() => pay("94.50"), db, "more than the amount still due");
        await refused(() => pay("-1"), db, "above zero");
        const request = randomUUID();
        await pay("40", request);
        await pay("40", request);
        const now = () => one(db, "select status,amount_paid,balance_due from public.sales_invoices where id=$1", [id]);
        expect(await now()).toEqual({ status: "partially_paid", amount_paid: "40.00", balance_due: "54.49" });
        await refused(
          () => db.query("select public.void_sales_invoice($1,'Wrong customer')", [id]),
          db,
          "Remove the recorded payments",
        );
        await pay("54.49");
        expect((await now()).status).toBe("paid");
        await refused(() => pay("1"), db, "not fully paid");
        const payments = (await db.query("select id from public.sales_payments where invoice_id=$1", [id])).rows;
        expect(payments).toHaveLength(2);
        for (const row of payments) await db.query("select public.remove_sales_payment($1,'Entered twice')", [row.id]);
        expect(await now()).toEqual({ status: "issued", amount_paid: "0.00", balance_due: "94.49" });
        await db.query("select public.void_sales_invoice($1,'Wrong customer')", [id]);
        expect((await now()).status).toBe("void");
        const next = await draft(db, org, buyer);
        const second = (await one(db, "select public.issue_sales_invoice($1) n", [next])).n as string;
        expect(Number(second.slice(-5))).toBe(Number(first.slice(-5)) + 1);
      },
    );
  });

  it("needs a customer, an amount and a sensible date", async () => {
    const org = await orgId("falcon-interiors");
    await withSetup(
      async () => {},
      { email: owner },
      async (db) => {
        const id = await draft(db, org, null);
        await refused(() => db.query("select public.issue_sales_invoice($1)", [id]), db, "Choose the customer");
        await refused(
          () =>
            db.query("select public.save_sales_invoice($1,null,$2)", [
              org,
              { title: "Dates", currency: "AED", issue_date: "2026-05-02", due_date: "2026-05-01", items: [line("1")] },
            ]),
          db,
          "due date",
        );
        await refused(
          () =>
            db.query("select public.save_sales_invoice($1,null,$2)", [
              org,
              { title: "None", currency: "AED", items: [] },
            ]),
          db,
          "between 1 and 200",
        );
        await db.query("select public.delete_sales_invoice_draft($1)", [id]);
        expect(await one(db, "select id from public.sales_invoices where id=$1", [id])).toBeUndefined();
      },
    );
  });

  it("lets an employee invoice only what a customer accepted, and never record money", async () => {
    const org = await orgId("falcon-interiors");
    let quote = "";
    let seller = "";
    let manager = "";
    await withSetup(
      async (db) => {
        const all = await people(db);
        seller = all.find((p) => p.key === "standard_user")!.email;
        manager = all.find((p) => p.key === "manager")!.email;
        await db.query(
          `update public.organization_memberships m set team_id=(select x.team_id from public.organization_memberships x
           join auth.users u on u.id=x.user_id where x.organization_id=$1 and u.email=$2)
           where m.organization_id=$1 and m.user_id=(select id from auth.users where email=$3)`,
          [org, manager, seller],
        );
        const buyer = await company(db, org, seller);
        await db.query(
          `update public.organization_settings set quotation_settings=(quotation_settings-'discount_approval_threshold')||'{"approval_required":false}'::jsonb where organization_id=$1`,
          [org],
        );
        await as(db, seller);
        quote = (
          await one(db, "select public.create_quotation($1,$2) id", [
            org,
            { title: "Sold", currency: "AED", company_id: buyer, items: [line("100")] },
          ])
        ).id;
        await db.query("select public.submit_quotation($1)", [quote]);
        await db.query("select public.mark_quotation_sent($1,'manual')", [quote]);
        await db.query("reset role");
      },
      { email: owner },
      async (db) => {
        await as(db, seller);
        await refused(
          () => db.query("select public.create_sales_invoice_from_quotation($1)", [quote]),
          db,
          "customer accepted",
        );
        await db.query("select public.record_quotation_response($1,'accepted',null)", [quote]);
        const id = (await one(db, "select public.create_sales_invoice_from_quotation($1) id", [quote])).id;
        await refused(
          () => db.query("select public.create_sales_invoice_from_quotation($1)", [quote]),
          db,
          "already has an invoice",
        );
        const own = await draft(db, org, null);
        await refused(() => db.query("select public.issue_sales_invoice($1)", [own]), db, "A manager has to issue");
        await db.query("select public.issue_sales_invoice($1)", [id]);
        expect((await one(db, "select public.sales_invoice_rights($1) r", [id])).r).toMatchObject({
          pay: false,
          correct: false,
        });
        const pay = () =>
          db.query("select public.record_sales_payment($1,$2)", [
            id,
            { amount: "5", method: "cash", request_id: randomUUID() },
          ]);
        await refused(pay, db, "permission");
        await refused(() => db.query("select public.void_sales_invoice($1,'No reason')", [id]), db, "permission");
        for (const sql of [
          "update public.sales_invoices set total=1",
          "insert into public.sales_payments(organization_id,invoice_id,amount,method,paid_on,request_id) select organization_id,id,1,'cash',current_date,gen_random_uuid() from public.sales_invoices",
          "delete from public.sales_invoice_items",
          "select customer from public.sales_invoices",
          "select public.emit_sales_invoice_overdue_notices(5)",
        ])
          await refused(() => db.query(sql), db, "permission denied");
        await as(db, manager);
        await pay();
        await db.query("reset role");
        expect(
          await one(
            db,
            "select count(*)::int n from public.notifications where user_id=$1 and link='/app/invoices/'||$2 and type='quotation.invoice_payment'",
            [await userId(seller), id],
          ),
        ).toEqual({ n: 1 });
        // Overdue is told once.
        await db.query("select private.allow_workflow('sales_invoice')");
        await db.query(
          "update public.sales_invoices set issue_date=current_date-40,due_date=current_date-10 where id=$1",
          [id],
        );
        await db.query("select private.end_workflow('sales_invoice')");
        const told = () => one(db, "select public.emit_sales_invoice_overdue_notices(500) n");
        expect((await told()).n).toBeGreaterThanOrEqual(1);
        expect((await told()).n).toBe(0);
        await refused(() => db.query("update public.sales_invoices set total=1 where id=$1", [id]), db, "workflow");
      },
    );
  });

  it("is closed to other organizations and to visitors", async () => {
    const org = await orgId("falcon-interiors");
    await withSetup(
      async () => {},
      { email: owner },
      async (db) => {
        const id = await draft(db, org, null);
        await db.query("reset role");
        const outsider = (
          await one(
            db,
            `select u.email from public.organization_memberships m join auth.users u on u.id=m.user_id
             where m.organization_id<>$1 and m.status='active' and not exists(select 1 from public.organization_memberships x
              where x.organization_id=$1 and x.user_id=m.user_id) limit 1`,
            [org],
          )
        ).email;
        await as(db, outsider);
        expect(await one(db, "select id from public.sales_invoices where id=$1", [id])).toBeUndefined();
        expect(await one(db, "select id from public.sales_invoice_items where invoice_id=$1", [id])).toBeUndefined();
        expect((await one(db, "select public.sales_invoice_parties($1) p", [id])).p).toBeNull();
        expect((await one(db, "select public.sales_invoice_rights($1) p", [id])).p).toBeNull();
        expect((await db.query("select * from public.sales_invoice_summary($1)", [org])).rows).toEqual([]);
        for (const sql of ["delete_sales_invoice_draft($1)", "issue_sales_invoice($1)"])
          await refused(() => db.query(`select public.${sql}`, [id]), db, "permission");
        await db.query("reset role");
        await db.query("set local role anon");
        await refused(() => db.query("select id from public.sales_invoices"), db, "permission denied");
      },
    );
  });
});
