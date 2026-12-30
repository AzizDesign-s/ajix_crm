import { createHash } from "node:crypto";
import type { PoolClient } from "pg";
import { afterAll, describe, expect, it } from "vitest";
import { closePool, expectDbError, orgId, TEST_DATABASE_URL, userId, withSetup } from "./db-helpers";

afterAll(closePool);

async function as(db: PoolClient, email: string, aal: "aal1" | "aal2" = "aal1") {
  const sub = await userId(email);
  await db.query("reset role");
  await db.query("select set_config('request.jwt.claims',$1,true)", [
    JSON.stringify({ sub, role: "authenticated", aal }),
  ]);
  await db.query("set local role authenticated");
}
const one = async (db: PoolClient, sql: string, params: unknown[] = []) => (await db.query(sql, params)).rows[0];

describe.skipIf(!TEST_DATABASE_URL)("third QA round", () => {
  const quote = {
    title: "Round three",
    currency: "AED",
    validity_days: 30,
    internal_notes: "Never return",
    customer_notes: "Thank you",
    items: [
      {
        name: "Desk",
        item_type: "custom",
        quantity: 1,
        unit: "unit",
        unit_price: "20.15",
        tax_category: "standard",
        tax_rate: 0,
      },
    ],
  };
  const service = async (db: PoolClient) => {
    await db.query("reset role");
    await db.query("select set_config('request.jwt.claims','{\"role\":\"service_role\"}',true)");
    await db.query("set local role service_role");
  };

  it("shows the customer the whole quotation, keeps the link to the last valid day and reports the answer", async () => {
    const org = await orgId("falcon-interiors");
    await withSetup(
      async (db) => {
        await db.query(
          `update public.organization_settings set quotation_settings=(quotation_settings-'discount_approval_threshold')||'{"approval_required":false}'::jsonb where organization_id=$1`,
          [org],
        );
      },
      { email: "owner@falcon.dev" },
      async (db) => {
        const id = (await one(db, "select public.create_quotation($1,$2) id", [org, quote])).id;
        const version = (await one(db, "select current_version_id v from public.quotations where id=$1", [id])).v;
        await db.query("select public.submit_quotation($1)", [id]);
        await db.query("select public.mark_quotation_sent($1,'manual')", [id]);
        const token = (
          await one(db, "select public.workspace_quotation_response_link($1,$2,$3,'issue') t", [org, id, version])
        ).t;
        const digest = createHash("sha256").update(token).digest("hex");
        await db.query("reset role");
        expect(
          await one(
            db,
            `select l.expires_at=((v.valid_until+1)::timestamp at time zone o.timezone) exact, l.expires_at>now()+interval '8 days' lasts
             from private.quotation_customer_links l join public.quotation_versions v on v.id=l.version_id
             join public.organizations o on o.id=l.organization_id where l.digest=$1`,
            [digest],
          ),
        ).toEqual({ exact: true, lasts: true });
        await service(db);
        const preview = (await one(db, "select public.redeem_quotation_response_link($1,'preview') r", [digest])).r;
        expect(Object.keys(preview).sort()).toEqual(
          [
            "currency",
            "customer_notes",
            "discount_total",
            "issue_date",
            "items",
            "organization",
            "quote_number",
            "subtotal",
            "tax_total",
            "terms",
            "title",
            "total",
            "valid_until",
            "version_no",
          ].sort(),
        );
        expect(preview.items).toHaveLength(1);
        expect(JSON.stringify(preview)).not.toContain("Never return");
        await db.query("select public.redeem_quotation_response_link($1,'declined')", [digest]);
        await as(db, "owner@falcon.dev");
        expect(
          (
            await db.query("select type from public.notifications where link=$1 and type like 'quotation.customer_%'", [
              `/app/quotations/${id}`,
            ])
          ).rows,
        ).toEqual([{ type: "quotation.customer_declined" }]);
      },
    );
  });

  it("does not tell a person about the answer they recorded themselves", async () => {
    const org = await orgId("falcon-interiors");
    await withSetup(
      async (db) => {
        await db.query(
          `update public.organization_settings set quotation_settings=(quotation_settings-'discount_approval_threshold')||'{"approval_required":false}'::jsonb where organization_id=$1`,
          [org],
        );
      },
      { email: "owner@falcon.dev" },
      async (db) => {
        const id = (await one(db, "select public.create_quotation($1,$2) id", [org, quote])).id;
        await db.query("select public.submit_quotation($1)", [id]);
        await db.query("select public.mark_quotation_sent($1,'manual')", [id]);
        await db.query("select public.record_quotation_response($1,'accepted',null)", [id]);
        const found = await db.query(
          "select 1 from public.notifications where link=$1 and type='quotation.customer_accepted'",
          [`/app/quotations/${id}`],
        );
        expect(found.rowCount).toBe(0);
      },
    );
  });

  it("tells only the customer's workspace managers when an invoice is issued", async () => {
    const org = await orgId("falcon-interiors");
    await withSetup(
      async (db) => {
        await db.query(
          "insert into public.billing_invoices(organization_id,invoice_number,status) values($1,'QA-R3-1','draft')",
          [org],
        );
        await db.query(
          "update public.billing_invoices set status='issued',issued_at=now() where invoice_number='QA-R3-1'",
        );
      },
      { email: "owner@falcon.dev" },
      async (db) => {
        const mine =
          "select link from public.notifications where type='subscription.invoice_issued' and title like '%QA-R3-1%'";
        expect((await db.query(mine)).rows).toEqual([{ link: "/app/billing" }]);
        for (const other of ["sara@falcon.dev", "owner@oasis.dev"]) {
          await as(db, other);
          expect((await db.query(mine)).rowCount).toBe(0);
        }
      },
    );
  });

  it("counts a partly paid invoice past its due date as overdue", async () => {
    const org = await orgId("oasis-realty");
    await withSetup(
      async () => {},
      { email: "admin@ajix.dev", aal: "aal2" },
      async (db) => {
        const read = async () =>
          (await one(db, "select public.platform_dashboard(now()-interval '30 days',now()) d")).d;
        const before = await read();
        await db.query("reset role");
        await db.query(
          "update public.billing_invoices set issue_date=current_date-20,due_date=current_date-3 where organization_id=$1 and status='partially_paid'",
          [org],
        );
        await as(db, "admin@ajix.dev", "aal2");
        const after = await read();
        expect(Number(after.revenue.overdue)).toBeGreaterThan(Number(before.revenue.overdue));
        expect(JSON.stringify((await one(db, "select public.platform_analytics() a")).a)).toContain("Overdue invoice");
        expect(after.organizations.paying + after.organizations.on_trial).toBeLessThanOrEqual(
          after.organizations.total,
        );
      },
    );
  });

  it("cancels or replaces a pending staff invitation only with permission and two-step sign-in", async () => {
    let invite = "";
    await withSetup(
      async (db) => {
        invite = (
          await one(
            db,
            `insert into public.invitations(kind,email,full_name,platform_role_id,token_hash,invited_by)
             select 'platform','round-three@ajix.test','Round Three',r.id,repeat('a',64),$1 from public.platform_roles r where r.key='auditor' returning id`,
            [await userId("admin@ajix.dev")],
          )
        ).id;
      },
      { email: "admin@ajix.dev", aal: "aal1" },
      async (db) => {
        const revoke = "select public.platform_revoke_staff_invite($1) ok";
        const reissue = "select public.platform_reissue_staff_invite($1) r";
        for (const sql of [revoke, reissue]) await expectDbError(db, sql, [invite], /permission/i);
        await as(db, "owner@falcon.dev", "aal2");
        for (const sql of [revoke, reissue]) await expectDbError(db, sql, [invite], /permission/i);
        await as(db, "admin@ajix.dev", "aal2");
        const fresh = (await one(db, reissue, [invite])).r;
        expect(fresh).toMatchObject({ email: "round-three@ajix.test", token: expect.any(String) });
        expect((await one(db, revoke, [invite])).ok).toBe(false);
        await db.query("reset role");
        const rows = (
          await db.query("select id,status from public.invitations where email='round-three@ajix.test' order by status")
        ).rows;
        expect(rows.map((row) => row.status)).toEqual(["pending", "revoked"]);
        await as(db, "admin@ajix.dev", "aal2");
        expect((await one(db, revoke, [rows[0].id])).ok).toBe(true);
        expect((await one(db, reissue, [rows[0].id])).r).toBeNull();
      },
    );
  });
});
