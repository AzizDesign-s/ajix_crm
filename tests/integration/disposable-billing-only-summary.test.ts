import { assignDisposableRestrictedLicense, clearDisposableRestrictedLicense } from "./restricted-license-fixture";
import { randomUUID } from "node:crypto";
import type { PoolClient } from "pg";
import { afterAll, describe, expect, it } from "vitest";
import { closePool, expectDbError, getPool, TEST_DATABASE_URL } from "./db-helpers";

function isolatedTarget() {
  if (process.env.AJIX_DISPOSABLE_BILLING_ONLY !== "1") return false;
  if (!TEST_DATABASE_URL) throw new Error("The disposable commercial scenario requires TEST_DATABASE_URL");
  const url = new URL(TEST_DATABASE_URL);
  if (
    !["postgres:", "postgresql:"].includes(url.protocol) ||
    !["127.0.0.1", "[::1]"].includes(url.hostname) ||
    url.search ||
    (!["/ajix_billing_boundary_qa", "/ajix_billing_boundary_lifecycle_qa"].includes(url.pathname) &&
      !(url.hostname === "127.0.0.1" && url.port === "55439" && url.pathname === "/ajix_workspace_full_1348_qa"))
  )
    throw new Error("Commercial acceptance requires a numeric loopback test/qa/disposable database and no URL options");
  return true;
}

const suite = isolatedTarget() ? describe : describe.skip;
afterAll(closePool);

async function actor(db: PoolClient, sub: string, aal: "aal1" | "aal2") {
  await db.query("set local role authenticated");
  await db.query("select set_config('request.jwt.claims',$1,true)", [
    JSON.stringify({ sub, role: "authenticated", aal }),
  ]);
}

suite("disposable billing-only summary", () => {
  it("keeps Billing-only access dormant, exact and read-only", async () => {
    const db = await getPool().connect();
    const staff = randomUUID(),
      owner = randomUUID(),
      name = "qa-commercial-" + owner;
    const ownerEmail = owner + "@example.test";
    try {
      await db.query("begin");
      await db.query("insert into auth.users(id,email) values($1,$2),($3,$4)", [
        staff,
        staff + "@example.test",
        owner,
        ownerEmail,
      ]);
      const staffRow = await db.query(
        "insert into public.platform_users(user_id,role_id,status,mfa_required) select $1,id,'active',true from public.platform_roles where key='super_admin'",
        [staff],
      );
      expect(staffRow.rowCount).toBe(1);

      await actor(db, staff, "aal2");
      const pkg = (
        await db.query<{ id: string }>(
          "insert into public.packages(key,name,tier,created_by) values($1,$1,'custom',$2) returning id",
          [name, staff],
        )
      ).rows[0]!.id;
      const version = (
        await db.query<{ id: string }>(
          "insert into public.package_versions(package_id,version,monthly_price,user_limit,storage_limit_mb,created_by) values($1,1,125,2,500,$2) returning id",
          [pkg, staff],
        )
      ).rows[0]!.id;
      await db.query(
        "insert into public.package_version_modules(package_version_id,module_key,inclusion) values($1,'leads','included'),($1,'marketing','optional')",
        [version],
      );
      const input = {
        name,
        slug: name,
        package_version_id: version,
        subscription: { mode: "trial", billing_cycle: "monthly" },
        owner: { email: ownerEmail, full_name: "Fictional QA Owner" },
      };
      await expectDbError(db, "select public.provision_organization($1)", [input], /current published version/i);
      await db.query("update public.package_versions set is_published=true,published_at=now() where id=$1", [version]);
      await db.query("update public.packages set current_version_id=$1 where id=$2", [version, pkg]);

      const provision = (
        await db.query<{ result: { organization_id: string; subscription_id: string; invitation_token: string } }>(
          "select public.provision_organization($1) as result",
          [input],
        )
      ).rows[0]!.result;
      expect(provision.organization_id).toBeTruthy();

      const org = provision.organization_id,
        sub = provision.subscription_id;
      const bill = "select public.workspace_billing_only_summary($1,$2) as result";
      await actor(db, owner, "aal1");
      await db.query("select public.accept_invitation($1)", [provision.invitation_token]);
      await db.query("reset role");
      await db.query("select set_config('request.jwt.claims','{}',true)");
      const billingUser = randomUUID(),
        membership = randomUUID();
      await db.query("insert into auth.users(id,email) values($1,$2)", [billingUser, billingUser + "@example.test"]);
      const addMember =
        "insert into public.organization_memberships(id,organization_id,user_id,role_id,status,license_key) select $1,$2,$3,role_id,'active','billing' from public.organization_memberships where organization_id=$2 and user_id=$4";
      await expectDbError(db, addMember, [membership, org, billingUser, owner], /supported_license/i);
      const role = randomUUID();
      await db.query(
        "insert into public.organization_roles(id,organization_id,key,name) values($1,$2,'qa_billing','Synthetic billing role')",
        [role, org],
      );
      await db.query(
        "insert into public.organization_memberships(id,organization_id,user_id,role_id,status) values($1,$2,$3,$4,'active')",
        [membership, org, billingUser, role],
      );
      const invoiceId = randomUUID(),
        issued = "QA-ISSUED-" + randomUUID();
      await db.query(
        "insert into public.billing_invoices(id,organization_id,subscription_id,invoice_number,status,issued_at,total,notes) values($1,$2,$3,$4,'issued',now(),90,'private QA note')",
        [invoiceId, org, sub, issued],
      );
      await db.query(
        "insert into public.billing_invoices(organization_id,subscription_id,invoice_number,status,total,notes) values($1,$2,$3,'draft',100,'private draft')",
        [org, sub, "QA-DRAFT-" + randomUUID()],
      );
      await db.query(
        "insert into public.billing_invoices(organization_id,invoice_number,status,issued_at,total) values($1,$2,'issued',now(),110)",
        [org, "QA-UNLINKED-" + randomUUID()],
      );
      await actor(db, billingUser, "aal2");
      await expectDbError(db, bill, [org, sub], /permission/i);
      await db.query("reset role");
      await assignDisposableRestrictedLicense(db, staff, org, sub, membership, "billing");
      await actor(db, billingUser, "aal1");
      await expectDbError(db, bill, [org, sub], /permission/i);
      await db.query("reset role");
      await db.query("update public.organizations set storage_used_bytes=1048576 where id=$1", [org]);
      await db.query("update public.subscriptions set grace_ends_at=$2 where id=$1", [sub, "2027-01-03T00:00:00Z"]);
      await db.query(
        "insert into public.subscription_history(organization_id,subscription_id,event,to_status,details,created_at) select $1,$2,'qa_history','active','{\"private\":true}',now()+n * interval '1 second' from generate_series(1,21) n",
        [org, sub],
      );
      await actor(db, billingUser, "aal2");
      const report = (await db.query(bill, [org, sub])).rows[0]?.result;
      expect(report).toMatchObject({
        subscription_id: sub,
        plan_name: name,
        active_full_seats: 1,
        legacy_full_seat_limit: 2,
        effective_full_seat_limit: 2,
        storage_used_bytes: 1048576,
        storage_limit_mb: 500,
      });
      expect(new Date(report.grace_ends_at).toISOString()).toBe("2027-01-03T00:00:00.000Z");
      expect(typeof report.trial_ends_at).toBe("string");
      const history = "select public.workspace_billing_only_history($1,$2,$3) result";
      const firstPage = (await db.query(history, [org, sub, 1])).rows[0].result;
      const secondPage = (await db.query(history, [org, sub, 2])).rows[0].result;
      expect(firstPage.total).toBeGreaterThanOrEqual(21);
      expect(firstPage.rows).toHaveLength(20);
      expect(secondPage.rows.length).toBeGreaterThan(0);
      expect(secondPage.total).toBe(firstPage.total);
      expect(new Set([...firstPage.rows, ...secondPage.rows].map((r) => r.id)).size).toBe(
        firstPage.rows.length + secondPage.rows.length,
      );
      expect(firstPage.rows[0]).not.toHaveProperty("details");
      expect(firstPage.rows[0]).not.toHaveProperty("actor_id");
      expect(report.invoices).toHaveLength(1);
      expect(report.invoices[0]).toMatchObject({
        invoice_number: issued,
        status: "issued",
        total: 90,
        balance_due: 90,
      });
      expect(report.invoices[0]).not.toHaveProperty("notes");
      await expectDbError(db, bill, [org, randomUUID()], /permission/i);
      await expectDbError(db, bill, [randomUUID(), sub], /permission/i);
      await expectDbError(
        db,
        "select public.record_invoice_payment($1,1,'cash',null,current_date)",
        [invoiceId],
        /permission/i,
      );
      expect((await db.query("select public.my_access_summary() as result")).rows[0]?.result.organizations).toEqual([]);
      await expectDbError(
        db,
        "select public.crm_report($1,'pipeline',now()-interval '7 days',now(),'{}')",
        [org],
        /access to reports/i,
      );
      await actor(db, owner, "aal2");
      await expectDbError(db, bill, [org, sub], /permission/i);
      await db.query("reset role");
      await clearDisposableRestrictedLicense(db, staff, org, sub, membership, "billing", "revoke");
      await actor(db, billingUser, "aal2");
      await expectDbError(db, bill, [org, sub], /permission/i);
    } finally {
      try {
        await db.query("rollback");
      } finally {
        db.release();
      }
    }
    expect((await getPool().query("select id from public.organizations where slug=$1", [name])).rowCount).toBe(0);
  });
});
