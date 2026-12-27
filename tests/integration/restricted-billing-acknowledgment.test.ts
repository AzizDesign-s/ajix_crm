import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { closePool, expectDbError, orgId, TEST_DATABASE_URL, userId, withSetup } from "./db-helpers";
import { reassignDisposableOperationalWork } from "./restricted-license-fixture";
const url = TEST_DATABASE_URL ? new URL(TEST_DATABASE_URL) : null;
const enabled = Boolean(
  url && url.hostname === "127.0.0.1" && !url.search && url.pathname === "/ajix_restricted_billing_acknowledgment_qa",
);
afterAll(closePool);
describe.skipIf(!enabled)("Billing-only payment acknowledgments", () => {
  it("requires the current launched assignment and exact reconciled subscription invoice payment", async () => {
    const org = await orgId("falcon-interiors"),
      other = await orgId("oasis-realty"),
      owner = await userId("owner@falcon.dev"),
      member = await userId("manager@falcon.dev"),
      staff = await userId("admin@ajix.dev");
    let sub = "",
      version = "",
      membership = "";
    await withSetup(
      async (db) => {
        const plan = (
          await db.query(
            "select id,package_version_id from public.subscriptions where organization_id=$1 and status='active'",
            [org],
          )
        ).rows[0];
        sub = plan.id;
        version = plan.package_version_id;
        membership = (
          await db.query("select id from public.organization_memberships where organization_id=$1 and user_id=$2", [
            org,
            member,
          ])
        ).rows[0].id;
        await db.query(
          "insert into private.package_version_license_terms(package_version_id,license_key,seat_capacity)values($1,'billing',1) on conflict do nothing",
          [version],
        );
        await reassignDisposableOperationalWork(db, org, member, owner);
      },
      { email: "admin@ajix.dev", aal: "aal2" },
      async (db) => {
        const rpc = async (q: string, v: unknown[]) => (await db.query(q, v)).rows[0].v;
        const actor = async (sub: string, aal = "aal2") => {
          await db.query("set local role authenticated");
          await db.query("select set_config('request.jwt.claims',$1,true)", [
            JSON.stringify({ sub, role: "authenticated", aal }),
          ]);
        };
        const createInvoice = async (linked: boolean) =>
          rpc("select public.save_invoice($1::jsonb) v", [
            {
              organization_id: org,
              subscription_id: linked ? sub : null,
              currency: "AED",
              issue: true,
              notes: "Synthetic internal note",
              items: [{ description: "Synthetic", quantity: 1, unit_price: 200, discount_amount: 0, tax_rate: 0 }],
            },
          ]);
        const invoice = await createInvoice(true),
          foreignInvoice = await createInvoice(false);
        const createPayment = async (id: string, value: number, matched: boolean) => {
          await db.query(
            "select public.record_invoice_payment($1,$2,'bank_transfer','Private payment reference',current_date)",
            [id, value],
          );
          const p = (
            await db.query(
              "select p.id,p.paid_on::text,i.invoice_number from public.billing_payments p join public.billing_invoices i on i.id=p.invoice_id where p.invoice_id=$1 and p.amount=$2",
              [id, value],
            )
          ).rows[0];
          if (matched)
            expect(
              await rpc(
                "select public.confirm_platform_payment_reconciliation($1,'AED',$2,$3,'private-account',$4) v",
                [p.invoice_number, value, p.paid_on, "PRIVATE-" + randomUUID()],
              ),
            ).toBe("confirmed");
          return p;
        };
        const matched = await createPayment(invoice, 50, true),
          unmatched = await createPayment(invoice, 25, false),
          unlinked = await createPayment(foreignInvoice, 35, true);
        const list = "select public.restricted_billing_acknowledgment_list($1,$2) v";
        const get = "select public.restricted_billing_payment_acknowledgment($1,$2,$3,$4) v";
        await actor(member);
        await expectDbError(db, get, [org, sub, invoice, matched.id], /permission|denied|forbidden/i);
        await actor(staff);
        await rpc("select public.prepare_restricted_license_capacity($1,$2,'billing',null,1,true) v", [sub, version]);
        const contract = (await rpc("select public.review_restricted_license_capacity($1,$2) v", [org, sub])).contract;
        await rpc("select public.approve_restricted_license_capacity($1,$2,'billing',$3,1,null,$4,true) v", [
          org,
          sub,
          version,
          contract,
        ]);
        const state = await rpc("select public.read_restricted_license_launch_review($1,$2) v", [org, sub]);
        const approved = state.entries.find((e: { license_key: string }) => e.license_key === "billing").approved_at;
        await rpc("select public.set_restricted_license_launch_review($1,$2,$3,'billing',$4,false,true,true) v", [
          org,
          sub,
          version,
          approved,
        ]);
        const change = "select public.change_restricted_workspace_license($1,$2,$3,'full','billing',$4,false,true) v";
        expect(await rpc(change, [org, sub, membership, approved])).toBe("launch_disabled");
        await db.query("reset role");
        await db.query("update private.restricted_license_runtime set enabled=true where singleton");
        await actor(staff);
        expect(await rpc(change, [org, sub, membership, approved])).toBe("changed");
        await actor(member, "aal1");
        await expectDbError(db, list, [org, sub], /permission|denied|forbidden/i);
        await actor(member);
        const data = await rpc(list, [org, sub]);
        expect(data).toEqual([
          {
            payment_id: matched.id,
            invoice_id: invoice,
            invoice_number: matched.invoice_number,
            currency: "AED",
            amount: "50.00",
            paid_on: matched.paid_on,
          },
        ]);
        const receipt = await rpc(get, [org, sub, invoice, matched.id]);
        expect(receipt).toEqual({
          organization: expect.any(String),
          invoice_number: matched.invoice_number,
          currency: "AED",
          amount: "50.00",
          paid_on: matched.paid_on,
        });
        expect(JSON.stringify([data, receipt])).not.toMatch(
          /private-account|PRIVATE-|Private payment reference|internal note/i,
        );
        expect(await rpc(get, [org, sub, invoice, unmatched.id])).toBeNull();
        expect(await rpc(get, [org, sub, foreignInvoice, unlinked.id])).toBeNull();
        expect(await rpc(get, [org, sub, foreignInvoice, matched.id])).toBeNull();
        await expectDbError(db, list, [other, sub], /permission|denied|forbidden/i);
        await expectDbError(db, list, [org, randomUUID()], /permission|denied|forbidden/i);
        await expectDbError(
          db,
          "select public.workspace_payment_acknowledgment($1,$2)",
          [org, matched.id],
          /permission|denied|forbidden/i,
        );
        await db.query("reset role");
        await db.query("update private.restricted_license_runtime set enabled=false where singleton");
        await actor(member);
        await expectDbError(db, get, [org, sub, invoice, matched.id], /permission|denied|forbidden/i);
      },
    );
  });
});
