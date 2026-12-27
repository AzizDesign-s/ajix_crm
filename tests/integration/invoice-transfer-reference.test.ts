import { afterAll, describe, expect, it } from "vitest";
import { closePool, expectDbError, orgId, TEST_DATABASE_URL, userId, withSetup } from "./db-helpers";
const url = TEST_DATABASE_URL ? new URL(TEST_DATABASE_URL) : null;
const enabled = Boolean(
  url && url.hostname === "127.0.0.1" && !url.search && url.pathname === "/ajix_invoice_transfer_reference_qa",
);
afterAll(closePool);

describe.skipIf(!enabled)("invoice transfer reference with no ledger effects", () => {
  it("scopes submission and review, keeps the claim out of settlement, and refuses draft invoices", async () => {
    const org = await orgId("falcon-interiors"),
      owner = await userId("owner@falcon.dev"),
      peer = await userId("owner@oasis.dev"),
      staff = await userId("admin@ajix.dev");
    await withSetup(
      async () => {},
      { email: "admin@ajix.dev", aal: "aal2" },
      async (db) => {
        const payload = {
          organization_id: org,
          currency: "AED",
          issue: false,
          items: [{ description: "Synthetic", quantity: 1, unit_price: 150, discount_amount: 0, tax_rate: 0 }],
        };
        const invoice = (await db.query("select public.save_invoice($1::jsonb) id", [payload])).rows[0].id;
        const draft = (await db.query("select public.save_invoice($1::jsonb) id", [payload])).rows[0].id;
        await db.query("select public.set_invoice_status($1,'issue')", [invoice]);
        const snapshot = async () =>
          (
            await db.query(
              "select status,balance_due,amount_paid,credit_total,(select count(*) from public.billing_payments where invoice_id=$1) payments from public.billing_invoices where id=$1",
              [invoice],
            )
          ).rows[0];
        const before = await snapshot();
        const actor = async (id: string, aal: string) => {
          await db.query("set local role authenticated");
          await db.query("select set_config('request.jwt.claims',$1,true)", [
            JSON.stringify({ sub: id, role: "authenticated", aal }),
          ]);
        };
        const query = "select public.update_invoice_transfer_reference($1,$2,$3,$4,$5,$6) v";
        const view = async (platform = false, id = invoice) =>
          (await db.query("select public.read_invoice_transfer_references($1,$2,$3) v", [org, id, platform])).rows[0].v;
        const transferOn = new Date().toISOString().slice(0, 10);
        const mutate = async (
          intent: string,
          reference: string | null = null,
          id: string | null = null,
          invoiceId = invoice,
        ) => (await db.query(query, [org, invoiceId, intent, reference, transferOn, id])).rows[0].v;
        await actor(owner, "aal1");
        await expectDbError(
          db,
          query,
          [org, invoice, "submit", "REF-EXAMPLE", transferOn, null],
          /permission|denied|forbidden/i,
        );
        await actor(peer, "aal2");
        await expectDbError(
          db,
          query,
          [org, invoice, "submit", "REF-EXAMPLE", transferOn, null],
          /permission|denied|forbidden/i,
        );
        await actor(owner, "aal2");
        expect(await view(false, draft)).toBeNull();
        expect(await mutate("submit", "REF-EXAMPLE", null, draft)).toBe("unavailable");
        await expectDbError(db, query, [org, invoice, "submit", "4111111111111111", transferOn, null], /invalid/i);
        await expectDbError(db, query, [org, invoice, "submit", "REF-EXAMPLE", "1900-01-01", null], /invalid/i);
        expect(await mutate("submit", "ref-example")).toBe("submitted");
        expect(await mutate("submit", "second-try")).toBe("duplicate");
        const r = (await view()).rows[0];
        expect(r).toMatchObject({ reference: "REF-EXAMPLE", status: "pending", transfer_on: transferOn });
        await expectDbError(db, "select * from private.invoice_transfer_references", [], /permission/i);
        await expectDbError(db, query, [org, invoice, "reviewed", null, null, r.id], /permission|denied|forbidden/i);
        expect(await mutate("withdrawn", null, r.id)).toBe("withdrawn");
        expect(await mutate("submit", "new-ref")).toBe("submitted");
        const id = (await view()).rows[0].id;
        await actor(staff, "aal2");
        expect((await view(true)).rows[0]).toMatchObject({ reference: "NEW-REF", status: "pending" });
        expect(await mutate("reviewed", null, id)).toBe("reviewed");
        expect(await mutate("declined", null, id)).toBe("not_pending");
        expect(await snapshot()).toEqual(before);
        await db.query("reset role");
        const audits = (
          await db.query(
            "select action,changes from public.audit_logs where organization_id=$1 and action like 'invoice_transfer.reference_%'",
            [org],
          )
        ).rows;
        expect(audits).toHaveLength(4);
        expect(JSON.stringify(audits)).not.toMatch(/REF-EXAMPLE|NEW-REF/i);
      },
    );
  });
});
