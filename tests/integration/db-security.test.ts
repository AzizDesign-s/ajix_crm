import type { PoolClient } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { asUser, closePool, count, expectDbError, getPool, orgId, TEST_DATABASE_URL, userId } from "./db-helpers";

/**
 * Database security tests. They run against a real PostgreSQL database that
 * has the Supabase stub, every migration and the development seed applied:
 *
 *   DATABASE_URL=postgres://postgres@localhost:5432 tests/db/reset-db.sh ajix_test --seed
 *   TEST_DATABASE_URL=postgres://postgres@localhost:5432/ajix_test npm run test:integration
 */
const suite = TEST_DATABASE_URL ? describe : describe.skip;

async function actAs(db: PoolClient, email: string, aal: "aal1" | "aal2" = "aal1") {
  const sub = await userId(email);
  await db.query("select set_config('request.jwt.claims', $1, true)", [
    JSON.stringify({ sub, role: "authenticated", aal }),
  ]);
}

let falcon: string;
let oasis: string;
let nimbus: string;

beforeAll(async () => {
  if (!TEST_DATABASE_URL) return;
  falcon = await orgId("falcon-interiors");
  oasis = await orgId("oasis-realty");
  nimbus = await orgId("nimbus-it");
});
afterAll(closePool);

suite("tenant isolation and record scope (RLS)", () => {
  it("prevents cross-tenant reads", async () => {
    await asUser({ email: "omar@oasis.dev" }, async (db) => {
      expect(await count(db, "select 1 from leads where organization_id = $1", [falcon])).toBe(0);
      expect(await count(db, "select 1 from contacts where organization_id = $1", [falcon])).toBe(0);
      expect(await count(db, "select 1 from organizations where id = $1", [falcon])).toBe(0);
      expect(await count(db, "select 1 from leads where organization_id = $1", [oasis])).toBeGreaterThan(0);
    });
  });

  it("prevents cross-tenant writes", async () => {
    await asUser({ email: "owner@oasis.dev" }, async (db) => {
      await expectDbError(
        db,
        "insert into leads (organization_id, first_name) values ($1, 'Intruder')",
        [falcon],
        /row-level security|not have permission/,
      );
      const { rowCount } = await db.query("update leads set first_name = 'Hacked' where organization_id = $1", [
        falcon,
      ]);
      expect(rowCount).toBe(0);
    });
  });

  it("blocks cross-tenant foreign keys even when IDs are known", async () => {
    const { rows } = await getPool().query("select id from contacts where organization_id = $1 limit 1", [falcon]);
    await asUser({ email: "owner@oasis.dev" }, async (db) => {
      const pipeline = await db.query(
        "select p.id as pipeline_id, s.id as stage_id from pipelines p join pipeline_stages s on s.pipeline_id = p.id where p.organization_id = $1 and s.kind = 'open' limit 1",
        [oasis],
      );
      await expectDbError(
        db,
        "insert into deals (organization_id, name, pipeline_id, stage_id, contact_id) values ($1, 'X', $2, $3, $4)",
        [oasis, pipeline.rows[0].pipeline_id, pipeline.rows[0].stage_id, rows[0].id],
        /Select an active contact\./,
      );
      expect(
        await count(db, "select 1 from deals where organization_id=$1 and contact_id=$2", [oasis, rows[0].id]),
      ).toBe(0);
    });
  });

  it("limits standard users to their own records", async () => {
    const sara = await userId("sara@falcon.dev");
    await asUser({ email: "sara@falcon.dev" }, async (db) => {
      const visible = await db.query("select distinct owner_id from leads where organization_id = $1", [falcon]);
      expect(visible.rows.map((r) => r.owner_id)).toEqual([sara]);
      const { rowCount } = await db.query(
        "update leads set first_name = 'X' where organization_id = $1 and owner_id <> $2",
        [falcon, sara],
      );
      expect(rowCount).toBe(0);
      await expectDbError(
        db,
        "insert into leads (organization_id, first_name, owner_id) values ($1, 'Assigned to someone else', $2)",
        [falcon, await userId("rahul@falcon.dev")],
        /row-level security|You do not have permission to perform this action\./,
      );
    });
  });

  it("gives managers team scope and admins full scope", async () => {
    const [sara, rahul] = await Promise.all([userId("sara@falcon.dev"), userId("rahul@falcon.dev")]);
    await asUser({ email: "manager@falcon.dev" }, async (db) => {
      expect(await count(db, "select 1 from leads where owner_id = $1", [sara])).toBeGreaterThan(0);
      expect(await count(db, "select 1 from leads where owner_id = $1", [rahul])).toBe(0);
    });
    await asUser({ email: "owner@falcon.dev" }, async (db) => {
      expect(await count(db, "select 1 from leads where owner_id = $1", [rahul])).toBeGreaterThan(0);
    });
  });

  it("reports are limited to records the user can see", async () => {
    const all = await asUser(
      { email: "owner@falcon.dev" },
      async (db) =>
        (await db.query("select crm_dashboard($1, now() - interval '1 year', now()) as d", [falcon])).rows[0].d,
    );
    const own = await asUser(
      { email: "sara@falcon.dev" },
      async (db) =>
        (await db.query("select crm_dashboard($1, now() - interval '1 year', now()) as d", [falcon])).rows[0].d,
    );
    expect(own.leads.total).toBeLessThan(all.leads.total);
  });

  it("denies anonymous access to tables and privileged functions", async () => {
    await asUser({ anon: true }, async (db) => {
      await expectDbError(db, "select * from leads", [], /permission denied/);
      await expectDbError(db, "select provision_organization('{}'::jsonb)", [], /permission denied/);
    });
  });
});

suite("privilege escalation", () => {
  it("standard users cannot manage roles or memberships", async () => {
    await asUser({ email: "sara@falcon.dev" }, async (db) => {
      const role = await db.query(
        "select id from organization_roles where organization_id = $1 and key = 'standard_user'",
        [falcon],
      );
      await expectDbError(
        db,
        "select save_role($1, $2, 'Standard User', null, 10, $3::jsonb)",
        [falcon, role.rows[0].id, JSON.stringify([{ key: "roles.manage", scope: "all" }])],
        /permission/,
      );
      const { rowCount } = await db.query(
        "update organization_memberships set role_id = role_id where organization_id = $1",
        [falcon],
      );
      expect(rowCount).toBe(0);
      await expectDbError(
        db,
        "update organizations set status = 'active' where id = $1",
        [falcon],
        /permission denied/,
      );
    });
  });

  it("delegation cannot exceed the delegator's own access", async () => {
    await asUser({ email: "owner@falcon.dev" }, async (db) => {
      // Give the manager role roles.manage, then act as the manager.
      const manager = await db.query(
        "select id from organization_roles where organization_id = $1 and key = 'manager'",
        [falcon],
      );
      const perms = await db.query("select permission_key as key, scope from role_permissions where role_id = $1", [
        manager.rows[0].id,
      ]);
      await db.query("select save_role($1, $2, 'Manager', null, 50, $3::jsonb)", [
        falcon,
        manager.rows[0].id,
        JSON.stringify([...perms.rows, { key: "roles.manage", scope: "all" }]),
      ]);
      await actAs(db, "manager@falcon.dev");
      await expectDbError(
        db,
        "select save_role($1, null, 'Super seller', null, 20, $2::jsonb)",
        [falcon, JSON.stringify([{ key: "leads.read", scope: "all" }])],
        /beyond your own access/,
      );
      await expectDbError(db, "select save_role($1, null, 'Peer', null, 60, '[]'::jsonb)", [falcon], /below your own/);
      const created = await db.query("select save_role($1, null, 'Junior seller', null, 20, $2::jsonb) as id", [
        falcon,
        JSON.stringify([{ key: "leads.read", scope: "team" }]),
      ]);
      expect(created.rows[0].id).toBeTruthy();
    });
  });

  it("the last organization administrator cannot be removed", async () => {
    await asUser({ email: "owner@oasis.dev" }, async (db) => {
      const me = await db.query("select id from organization_memberships where organization_id = $1 and user_id = $2", [
        oasis,
        await userId("owner@oasis.dev"),
      ]);
      await expectDbError(
        db,
        'select update_membership($1, \'{"status":"deactivated"}\')',
        [me.rows[0].id],
        /own role or status/,
      );
    });
  });

  it("platform staff cannot read customer CRM data without an approved grant", async () => {
    await asUser({ email: "admin@ajix.dev", aal: "aal2" }, async (db) => {
      expect(await count(db, "select 1 from organizations")).toBeGreaterThan(0);
      expect(await count(db, "select 1 from leads")).toBe(0);
    });
  });

  it("platform permissions require MFA (aal2) when enforced", async () => {
    await asUser({ email: "admin@ajix.dev", aal: "aal1" }, async (db) => {
      await db.query("reset role");
      await db.query("update platform_users set mfa_required = true where user_id = $1", [
        await userId("admin@ajix.dev"),
      ]);
      await db.query("set local role authenticated");
      expect(await count(db, "select 1 from billing_invoices")).toBe(0);
      await actAs(db, "admin@ajix.dev", "aal2");
      expect(await count(db, "select 1 from billing_invoices")).toBeGreaterThan(0);
    });
  });
});

suite("organization, subscription and module enforcement", () => {
  it("suspended organizations lose access", async () => {
    await asUser({ email: "admin@ajix.dev", aal: "aal2" }, async (db) => {
      await db.query("select set_organization_status($1, 'suspended', 'Unpaid invoices')", [oasis]);
      await actAs(db, "omar@oasis.dev");
      expect(await count(db, "select 1 from leads")).toBe(0);
      const ctx = await db.query("select get_workspace_context($1) as c", [oasis]);
      expect(ctx.rows[0].c.access_level).toBe("none");
      expect(ctx.rows[0].c.reason).toBe("organization_suspended");
    });
  });

  it("deactivated users lose access", async () => {
    await asUser({ email: "owner@falcon.dev" }, async (db) => {
      const m = await db.query("select id from organization_memberships where user_id = $1", [
        await userId("rahul@falcon.dev"),
      ]);
      await db.query('select update_membership($1, \'{"status":"deactivated"}\')', [m.rows[0].id]);
      await actAs(db, "rahul@falcon.dev");
      expect(await count(db, "select 1 from leads")).toBe(0);
    });
  });

  it("expired subscriptions become read-only and keep data", async () => {
    await asUser({ email: "admin@ajix.dev", aal: "aal2" }, async (db) => {
      await db.query("select change_subscription($1, 'expire', '{}')", [oasis]);
      await actAs(db, "owner@oasis.dev");
      expect(await count(db, "select 1 from leads")).toBeGreaterThan(0);
      await expectDbError(
        db,
        "insert into leads (organization_id, first_name) values ($1, 'New')",
        [oasis],
        /row-level security/,
      );
    });
  });

  it("modules outside the entitlement are inaccessible", async () => {
    await asUser({ email: "owner@nimbus.dev" }, async (db) => {
      await expectDbError(
        db,
        "insert into products (organization_id, name) values ($1, 'Thing')",
        [nimbus],
        /row-level security/,
      );
      await expectDbError(db, "select create_quotation($1, '{}'::jsonb)", [nimbus], /permission/);
      await expectDbError(db, "select set_module_activation($1, 'quotations', true)", [nimbus], /not included/);
      await db.query("insert into leads (organization_id, first_name) values ($1, 'Allowed')", [nimbus]);
    });
  });

  it("deactivated modules are inaccessible even when entitled, and data is preserved", async () => {
    await asUser({ email: "owner@falcon.dev" }, async (db) => {
      const before = await count(db, "select 1 from products");
      expect(before).toBeGreaterThan(0);
      await expectDbError(db, "select set_module_activation($1, 'products', false)", [falcon], /dependent modules/);
      await db.query("select set_module_activation($1, 'quotations', false)", [falcon]);
      await db.query("select set_module_activation($1, 'products', false)", [falcon]);
      expect(await count(db, "select 1 from products")).toBe(0);
      await db.query("select set_module_activation($1, 'products', true)", [falcon]);
      expect(await count(db, "select 1 from products")).toBe(before);
    });
  });

  it("downgrades keep data while removing access to modules outside the new package", async () => {
    await asUser({ email: "admin@ajix.dev", aal: "aal2" }, async (db) => {
      const starter = await db.query("select current_version_id from packages where key = 'starter'");
      await db.query("select change_subscription($1, 'change_package', $2::jsonb)", [
        falcon,
        JSON.stringify({ package_version_id: starter.rows[0].current_version_id }),
      ]);
      await actAs(db, "owner@falcon.dev");
      expect(await count(db, "select 1 from quotations")).toBe(0);
      await db.query("reset role");
      expect(await count(db, "select 1 from quotations where organization_id = $1", [falcon])).toBeGreaterThan(0);
    });
  });

  it("enforces the subscription seat limit", async () => {
    await asUser({ email: "admin@ajix.dev", aal: "aal2" }, async (db) => {
      await db.query("select change_subscription($1, 'update_limits', '{\"user_limit\":2}')", [oasis]);
      await db.query("reset role");
      const role = await db.query(
        "select id from organization_roles where organization_id = $1 and key = 'standard_user'",
        [oasis],
      );
      const user = await db.query(
        "insert into auth.users (id,email) values (gen_random_uuid(),'extra@oasis.dev') returning id",
      );
      await expectDbError(
        db,
        "insert into organization_memberships (organization_id, user_id, role_id, status) values ($1, $2, $3, 'active')",
        [oasis, user.rows[0].id, role.rows[0].id],
        /Seat limit reached/,
      );
    });
  });
});

suite("support access", () => {
  async function setupSupportUser(db: PoolClient) {
    await db.query("reset role");
    const u = await db.query(
      "insert into auth.users (id,email) values (gen_random_uuid(),'support@ajix.dev') returning id",
    );
    await db.query(
      "insert into platform_users (user_id, role_id, mfa_required) select $1, id, false from platform_roles where key = 'support_engineer'",
      [u.rows[0].id],
    );
    await db.query("set local role authenticated");
    await db.query("select set_config('request.jwt.claims', $1, true)", [
      JSON.stringify({ sub: u.rows[0].id, role: "authenticated", aal: "aal2" }),
    ]);
    return u.rows[0].id as string;
  }

  it("requires customer approval, is scoped, and expires", async () => {
    await asUser({ email: "owner@falcon.dev" }, async (db) => {
      const supportId = await setupSupportUser(db);
      const grant = await db.query(
        "select request_support_access($1, null, 'Investigating missing Meta leads', array['leads'], 2) as id",
        [falcon],
      );
      expect(await count(db, "select 1 from leads")).toBe(0);

      await actAs(db, "owner@falcon.dev");
      await db.query("select decide_support_access($1, true)", [grant.rows[0].id]);

      await db.query("select set_config('request.jwt.claims', $1, true)", [
        JSON.stringify({ sub: supportId, role: "authenticated", aal: "aal2" }),
      ]);
      expect(await count(db, "select 1 from leads")).toBeGreaterThan(0);
      expect(await count(db, "select 1 from deals")).toBe(0);
      const { rowCount } = await db.query("update leads set first_name = 'x'");
      expect(rowCount).toBe(0);

      await db.query("reset role");
      await db.query(
        "update support_access_grants set expires_at = now() - interval '1 minute', starts_at = now() - interval '2 hours' where id = $1",
        [grant.rows[0].id],
      );
      await db.query("set local role authenticated");
      expect(await count(db, "select 1 from leads")).toBe(0);
    });
  });
});

suite("business workflows", () => {
  it("prevents quotation self-approval and enforces separate state machines", async () => {
    await asUser({ email: "manager@falcon.dev" }, async (db) => {
      const q = await db.query("select create_quotation($1, $2::jsonb) as id", [
        falcon,
        JSON.stringify({
          title: "Self approval test",
          items: [{ name: "Consulting", quantity: 2, unit_price: 100, tax_rate: 5 }],
        }),
      ]);
      const id = q.rows[0].id;
      await db.query("select submit_quotation($1)", [id]);
      await expectDbError(
        db,
        "select decide_quotation($1, 'approved', null)",
        [id],
        /cannot approve a quotation you prepared/,
      );
      await expectDbError(db, "select mark_quotation_sent($1, 'email')", [id], /Only approved/);
      await expectDbError(
        db,
        "update quotations set internal_status = 'approved' where id = $1",
        [id],
        /approval workflow|quotation workflow/,
      );

      await actAs(db, "sara@falcon.dev");
      await expectDbError(
        db,
        "select decide_quotation($1, 'approved', null)",
        [id],
        /not an approver|Quotation not found/,
      );

      await actAs(db, "owner@falcon.dev");
      expect((await db.query("select decide_quotation($1, 'approved', null) as r", [id])).rows[0].r).toBe("approved");
      const totals = await db.query(
        "select v.total, v.tax_total, v.is_locked from quotations q join quotation_versions v on v.id = q.current_version_id where q.id = $1",
        [id],
      );
      expect(totals.rows[0]).toMatchObject({ total: "210.00", tax_total: "10.00", is_locked: true });

      const itemUpdate =
        "update quotation_items set unit_price = 1 where version_id = (select current_version_id from quotations where id = $1)";
      expect((await db.query(itemUpdate, [id])).rowCount).toBe(0);
      await db.query("reset role");
      await expectDbError(db, itemUpdate, [id], /locked/);
      await db.query("set local role authenticated");
      const revision = await db.query("select create_quotation_revision($1, 'Customer requested changes') as v", [id]);
      const state = await db.query(
        "select internal_status, customer_status, latest_version_no, current_version_id from quotations where id = $1",
        [id],
      );
      expect(state.rows[0]).toMatchObject({
        internal_status: "draft",
        customer_status: "not_sent",
        latest_version_no: 2,
        current_version_id: revision.rows[0].v,
      });
    });
  });

  it("converts leads transactionally and idempotently", async () => {
    await asUser({ email: "sara@falcon.dev" }, async (db) => {
      const lead = await db.query(
        "insert into leads (organization_id, first_name, last_name, email, company_name, estimated_value) values ($1, 'Convert', 'Me', 'convert.me@example.test', 'Convert Co', 5000) returning id",
        [falcon],
      );
      const payload = JSON.stringify({ contact_mode: "new", company_mode: "new", create_deal: true });
      const first = await db.query("select convert_lead($1, $2::jsonb) as r", [lead.rows[0].id, payload]);
      const second = await db.query("select convert_lead($1, $2::jsonb) as r", [lead.rows[0].id, payload]);
      expect(first.rows[0].r.already_converted).toBe(false);
      expect(second.rows[0].r.already_converted).toBe(true);
      expect(second.rows[0].r.contact_id).toBe(first.rows[0].r.contact_id);
      expect(await count(db, "select 1 from contacts where source_lead_id = $1", [lead.rows[0].id])).toBe(1);
      expect(await count(db, "select 1 from deals where lead_id = $1", [lead.rows[0].id])).toBe(1);
      await expectDbError(
        db,
        "update leads set status_id = (select id from lead_statuses where organization_id = $1 and key = 'new') where id = $2",
        [falcon, lead.rows[0].id],
        /conversion workflow/,
      );
    });
  });

  it("requires a contact for conversion", async () => {
    await asUser({ email: "sara@falcon.dev" }, async (db) => {
      const lead = await db.query(
        "insert into leads (organization_id, first_name) values ($1, 'No contact') returning id",
        [falcon],
      );
      await expectDbError(
        db,
        'select convert_lead($1, \'{"contact_mode":"none"}\'::jsonb)',
        [lead.rows[0].id],
        /contact is required/,
      );
    });
  });

  it("validates deal stage transitions on the server", async () => {
    await asUser({ email: "owner@falcon.dev" }, async (db) => {
      const deal = await db.query(
        "select id, stage_id from deals where organization_id = $1 and status = 'open' limit 1",
        [falcon],
      );
      const stages = await db.query(
        "select id, kind from pipeline_stages where pipeline_id = (select pipeline_id from deals where id = $1) order by sort_order",
        [deal.rows[0].id],
      );
      const lost = stages.rows.find((s) => s.kind === "lost");
      const open = stages.rows.find((s) => s.kind === "open" && s.id !== deal.rows[0].stage_id);
      await expectDbError(
        db,
        "update deals set stage_id = $2 where id = $1",
        [deal.rows[0].id, open.id],
        /pipeline workflow/,
      );
      await expectDbError(
        db,
        "select move_deal_stage($1, $2, null, null)",
        [deal.rows[0].id, lost.id],
        /lost reason is required/,
      );
      await db.query("select move_deal_stage($1, $2, null, null)", [deal.rows[0].id, open.id]);
      await db.query("select move_deal_stage($1, $2, 'Budget cut', null)", [deal.rows[0].id, lost.id]);
      expect(
        await count(db, "select 1 from deal_stage_history where deal_id = $1", [deal.rows[0].id]),
      ).toBeGreaterThanOrEqual(3);
      await expectDbError(db, "select move_deal_stage($1, $2, null, null)", [deal.rows[0].id, open.id], /reopened/);
      await db.query("select reopen_deal($1, $2)", [deal.rows[0].id, open.id]);

      const otherPipelineStage = await db.query(
        "select s.id from pipeline_stages s where s.organization_id = $1 and s.pipeline_id <> (select pipeline_id from deals where id = $2) limit 1",
        [oasis, deal.rows[0].id],
      );
      if (otherPipelineStage.rows[0]) {
        await expectDbError(
          db,
          "select move_deal_stage($1, $2, null, null)",
          [deal.rows[0].id, otherPipelineStage.rows[0].id],
          /does not belong/,
        );
      }
    });
  });

  it("detects duplicates without merging and supports controlled review", async () => {
    await asUser({ email: "sara@falcon.dev" }, async (db) => {
      const original = await db.query(
        "insert into leads (organization_id, first_name, phone) values ($1, 'Dup', '+971 50 999 8877') returning id",
        [falcon],
      );
      const copy = await db.query(
        "insert into leads (organization_id, first_name, phone) values ($1, 'Dup copy', '050 999 8877') returning id",
        [falcon],
      );
      const cand = await db.query(
        "select id, reasons from duplicate_candidates where record_id = $1 and match_id = $2",
        [copy.rows[0].id, original.rows[0].id],
      );
      expect(cand.rows[0].reasons).toEqual(["phone"]);
      expect(
        await count(db, "select 1 from leads where id in ($1, $2) and deleted_at is null", [
          original.rows[0].id,
          copy.rows[0].id,
        ]),
      ).toBe(2);
      const {
        rows: [preview],
      } = await db.query("select workspace_lead_merge_preview($1,$2) as plan", [falcon, cand.rows[0].id]);
      expect(preview.plan.blocked).toBeNull();
      const {
        rows: [merged],
      } = await db.query("select workspace_merge_duplicate_lead($1,$2,$3) as merged", [
        falcon,
        cand.rows[0].id,
        JSON.stringify(preview.plan.revision),
      ]);
      expect(merged.merged).toBe(true);
      expect(await count(db, "select 1 from leads where id = $1 and deleted_at is null", [copy.rows[0].id])).toBe(0);
    });
  });

  it("keeps audit logs append-only", async () => {
    const client = await getPool().connect();
    try {
      await client.query("begin");
      await expectDbError(
        client,
        "update audit_logs set action = 'tampered' where id = (select id from audit_logs limit 1)",
        [],
        /append-only/,
      );
      await expectDbError(
        client,
        "delete from audit_logs where id = (select id from audit_logs limit 1)",
        [],
        /append-only/,
      );
    } finally {
      await client.query("rollback");
      client.release();
    }
  });

  it("treats duplicate webhook deliveries idempotently", async () => {
    const client = await getPool().connect();
    try {
      await client.query("begin");
      await client.query(
        "insert into webhook_events (provider, event_id, signature_valid) values ('meta', 'evt-1', true)",
      );
      const again = await client.query(
        "insert into webhook_events (provider, event_id, signature_valid) values ('meta', 'evt-1', true) on conflict (provider, event_id) do nothing returning id",
      );
      expect(again.rowCount).toBe(0);
    } finally {
      await client.query("rollback");
      client.release();
    }
  });

  it("runs a reviewed self-assigned lead follow-up and notification with loop protection", async () => {
    const client = await getPool().connect();
    try {
      await client.query("begin");
      const owner = await userId("owner@falcon.dev");
      await client.query("update public.automation_workflows set is_active=false");
      // Database-only authorization fixture, always inside the transaction rolled back below.
      // The real local Auth schema already has this table; its required columns differ from the stub.
      const authSchema = await client.query(
        "select to_regclass('auth.mfa_factors') is not null as present, exists(select 1 from information_schema.columns where table_schema='auth' and table_name='mfa_factors' and column_name='factor_type') as real",
      );
      if (!authSchema.rows[0].present) {
        await client.query(
          "create table auth.mfa_factors(id uuid primary key,user_id uuid not null,status text not null)",
        );
      }
      if (authSchema.rows[0].real) {
        const local = TEST_DATABASE_URL ? new URL(TEST_DATABASE_URL) : null;
        if (
          local?.hostname !== "127.0.0.1" ||
          local.port !== "55422" ||
          local.pathname !== "/postgres" ||
          process.env.E2E_LOCAL_AUTH_QA !== "1"
        ) {
          throw new Error("Real Auth test fixture requires the isolated local QA database");
        }
        await client.query(
          "insert into auth.mfa_factors(id,user_id,status,factor_type,created_at,updated_at) values(gen_random_uuid(),$1,'verified','totp',now(),now())",
          [owner],
        );
      } else {
        await client.query("insert into auth.mfa_factors(id,user_id,status) values(gen_random_uuid(),$1,'verified')", [
          owner,
        ]);
      }
      await client.query("set local role authenticated");
      await actAs(client, "owner@falcon.dev", "aal2");
      await client.query(
        "insert into public.automation_workflows(organization_id,name,trigger_event,conditions,actions,is_active) values($1,'Reviewed Meta follow-up QA','lead.created',$2,$3,true)",
        [
          falcon,
          JSON.stringify([{ field: "source_key", operator: "eq", value: "meta_ads" }]),
          JSON.stringify([
            { type: "create_task", subject: "Synthetic follow-up", due_in_hours: 1, priority: "high" },
            { type: "notify", title: "Synthetic notice" },
          ]),
        ],
      );
      const lead = await client.query(
        "insert into leads (organization_id, first_name, source_id, owner_id) values ($1, 'Meta person', (select id from lead_sources where organization_id = $1 and key = 'meta_ads'),$2) returning id",
        [falcon, owner],
      );
      await client.query("set local role service_role");
      await client.query("select set_config('request.jwt.claims',$1,true)", [JSON.stringify({ role: "service_role" })]);
      const result = await client.query("select process_automation(100) as r");
      await client.query("reset role");
      expect(result.rows[0].r.processed).toBeGreaterThan(0);
      expect(
        await count(client, "select 1 from activities where lead_id = $1 and owner_id=$2", [lead.rows[0].id, owner]),
      ).toBe(1);
      expect(
        await count(client, "select 1 from notifications where organization_id=$1 and user_id=$2 and link=$3", [
          falcon,
          owner,
          "/app/leads/" + lead.rows[0].id,
        ]),
      ).toBe(1);
      expect(
        await count(client, "select 1 from automation_executions where entity_id = $1 and status = 'succeeded'", [
          lead.rows[0].id,
        ]),
      ).toBe(1);
      expect((await client.query("select private.automation_depth() n")).rows[0].n).toBe(0);
    } finally {
      await client.query("rollback");
      client.release();
    }
  });

  it("captures web-form leads only for allowed origins and active, entitled organizations", async () => {
    const client = await getPool().connect();
    try {
      await client.query("begin");
      const form = await client.query(
        "insert into web_forms (organization_id, name, allowed_origins) values ($1, 'Test form', array['https://falcon.example']) returning public_key",
        [falcon],
      );
      const key = form.rows[0].public_key as string;
      await client.query("set local role service_role");
      const ok = await client.query("select capture_web_form_lead($1, 'https://falcon.example', $2::jsonb) as r", [
        key,
        JSON.stringify({ full_name: "Web Visitor", email: "visitor@example.com", message: "Hi" }),
      ]);
      const leadId = ok.rows[0].r.lead_id as string;
      expect(
        await count(
          client,
          "select 1 from leads where id = $1 and organization_id = $2 and source_id = (select id from lead_sources where organization_id = $2 and key = 'website')",
          [leadId, falcon],
        ),
      ).toBe(1);
      await expectDbError(
        client,
        "select capture_web_form_lead($1, 'https://evil.example', '{\"email\":\"x@y.co\"}'::jsonb)",
        [key],
        /not allowed/,
      );
      await expectDbError(
        client,
        "select capture_web_form_lead($1, 'https://falcon.example', '{\"first_name\":\"NoContact\"}'::jsonb)",
        [key],
        /email address or phone/,
      );
      await client.query("reset role");
      await client.query("update organizations set status = 'suspended' where id = $1", [falcon]);
      await client.query("set local role service_role");
      await expectDbError(
        client,
        "select capture_web_form_lead($1, 'https://falcon.example', '{\"email\":\"x@y.co\"}'::jsonb)",
        [key],
        /not available/,
      );
    } finally {
      await client.query("rollback");
      client.release();
    }
  });

  it("does not let signed-in users or anonymous callers invoke lead-capture functions", async () => {
    await asUser({ email: "owner@falcon.dev" }, async (db) => {
      await expectDbError(db, "select capture_web_form_lead('x', null, '{}'::jsonb)", [], /permission denied/);
    });
    await asUser({ anon: true }, async (db) => {
      await expectDbError(db, "select register_meta_lead_event('e', 'p', 'f', '{}'::jsonb)", [], /permission denied/);
    });
  });

  it("ingests Meta leads idempotently and only for connected pages", async () => {
    const client = await getPool().connect();
    try {
      await client.query("begin");
      await client.query(
        "insert into meta_page_connections (organization_id, page_id, form_ids, access_token_ciphertext) values ($1, '1234567890', '{}', 'v1:test')",
        [falcon],
      );
      await client.query("set local role service_role");
      const first = (
        await client.query("select register_meta_lead_event('lg-1', '1234567890', '999', '{}'::jsonb) as r")
      ).rows[0].r;
      expect(first.connected).toBe(true);
      expect(first.organization_id).toBe(falcon);
      const dup = (await client.query("select register_meta_lead_event('lg-1', '1234567890', '999', '{}'::jsonb) as r"))
        .rows[0].r;
      expect(dup.duplicate).toBe(true);
      const unknown = (await client.query("select register_meta_lead_event('lg-2', '000000', '999', '{}'::jsonb) as r"))
        .rows[0].r;
      expect(unknown.connected).toBe(false);
      const leadId = (
        await client.query("select complete_meta_lead_event($1, $2, 'lg-1', $3::jsonb) as id", [
          first.event_id,
          first.connection_id,
          JSON.stringify({ full_name: "Meta Person", phone: "+971501234567" }),
        ])
      ).rows[0].id;
      const replay = (
        await client.query("select complete_meta_lead_event($1, $2, 'lg-1', $3::jsonb) as id", [
          first.event_id,
          first.connection_id,
          JSON.stringify({ full_name: "Meta Person", phone: "+971501234567" }),
        ])
      ).rows[0].id;
      expect(replay).toBe(leadId);
      expect(
        await count(client, "select 1 from leads where external_source = 'meta_lead_ads' and external_ref = 'lg-1'"),
      ).toBe(1);
      expect(await count(client, "select 1 from webhook_events where event_id = 'lg-1' and status = 'processed'")).toBe(
        1,
      );
    } finally {
      await client.query("rollback");
      client.release();
    }
  });
});
