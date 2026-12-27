import { randomUUID } from "node:crypto";
import type { PoolClient } from "pg";
import { afterAll, describe, expect, it } from "vitest";
import { closePool, expectDbError, getPool, TEST_DATABASE_URL } from "./db-helpers";

function isolatedTarget() {
  if (process.env.AJIX_DISPOSABLE_SALES_TARGET !== "1") return false;
  if (!TEST_DATABASE_URL) throw new Error("The disposable commercial scenario requires TEST_DATABASE_URL");
  const url = new URL(TEST_DATABASE_URL);
  if (
    !["postgres:", "postgresql:"].includes(url.protocol) ||
    !["127.0.0.1", "[::1]"].includes(url.hostname) ||
    url.search ||
    (!["/ajix_license_qa", "/ajix_sales_target_qa", "/ajix_org_foundation_qa"].includes(url.pathname) &&
      !/^\/(?:test|qa|disposable)[_a-z0-9-]*$/i.test(url.pathname))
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

suite("disposable monthly sales target", () => {
  it("counts only authorized same-currency won deals in the local workspace month", async () => {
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
        "insert into public.package_version_modules(package_version_id,module_key,inclusion) values($1,'leads','included'),($1,'marketing','optional'),($1,'deals','included'),($1,'reports','included')",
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

      const org = provision.organization_id;
      const read = "select public.workspace_monthly_sales_target($1) as result";
      const save = "select public.set_workspace_monthly_sales_target($1,$2,$3,$4) as result";
      await actor(db, owner, "aal1");
      await db.query("select public.accept_invitation($1)", [provision.invitation_token]);
      const readReport = async () => (await db.query(read, [org])).rows[0]?.result;
      const empty = await readReport();
      expect(empty).toMatchObject({
        target: null,
        achieved: 0,
        currency: "AED",
        timezone: "Asia/Dubai",
        can_set: true,
      });
      expect((await db.query(save, [org, empty.month_start, "USD", 500])).rows[0]?.result).toBe("stale");
      expect((await db.query(save, [org, empty.month_start, "AED", 500])).rows[0]?.result).toBe("saved");
      await expectDbError(db, read, [randomUUID()], /permission/i);
      await db.query("reset role");
      await db.query("select set_config('request.jwt.claims','{}',true)");
      const stage = (
        await db.query(
          "select p.id as pipeline,s.id as stage from public.pipelines p join public.pipeline_stages s on s.pipeline_id=p.id where p.organization_id=$1 and s.kind='won' limit 1",
          [org],
        )
      ).rows[0];
      expect(stage).toBeTruthy();
      const dealSql =
        "insert into public.deals(organization_id,name,pipeline_id,stage_id,value,currency,status,won_at,deleted_at) values($1,$2,$3,$4,$5,$6,$7,$8,$9)";
      const boundary = new Date(empty.month_start + "T00:00:00+04:00");
      const outside = new Date(boundary.getTime() - 1000);
      const fixtures = [
        ["exact-boundary", 120, "AED", "won", boundary, null],
        ["another-currency", 50, "USD", "won", boundary, null],
        ["older-month", 70, "AED", "won", outside, null],
        ["soft-deleted", 90, "AED", "won", boundary, new Date()],
        ["no-win-time", 110, "AED", "won", null, null],
        ["still-open", 130, "AED", "open", boundary, null],
      ];
      const openStage = (
        await db.query(
          "select id from public.pipeline_stages where organization_id=$1 and pipeline_id=$2 and kind='open' limit 1",
          [org, stage.pipeline],
        )
      ).rows[0]?.id;
      expect(openStage).toBeTruthy();
      // The production insertion trigger stamps a fresh win. For this synthetic
      // historical fixture, use the existing private workflow flag in this rolled-back test only.
      await db.query("select private.allow_workflow('deal_stage')");
      for (const row of fixtures) {
        const [label, amount, currency, status, won, deleted] = row;
        await db.query(dealSql, [
          org,
          label,
          stage.pipeline,
          status === "open" ? openStage : stage.stage,
          amount,
          currency,
          status,
          won,
          deleted,
        ]);
        await db.query("update public.deals set won_at=$3 where organization_id=$1 and name=$2", [org, label, won]);
      }
      await db.query("select private.end_workflow('deal_stage')");
      const viewer = randomUUID(),
        role = randomUUID();
      await db.query("insert into auth.users(id,email) values($1,$2)", [viewer, viewer + "@example.test"]);
      await db.query(
        "insert into public.organization_roles(id,organization_id,key,name) values($1,$2,'qa_target','Synthetic QA target viewer')",
        [role, org],
      );
      await db.query(
        "insert into public.role_permissions(organization_id,role_id,permission_key,scope) values($1,$2,'reports.read','all'),($1,$2,'deals.read','own')",
        [org, role],
      );
      await db.query(
        "insert into public.organization_memberships(organization_id,user_id,role_id,status) values($1,$2,$3,'active')",
        [org, viewer, role],
      );
      await actor(db, owner, "aal1");
      expect(await readReport()).toMatchObject({ target: 500, achieved: 120, currency: "AED" });
      await actor(db, viewer, "aal1");
      await expectDbError(db, read, [org], /permission/i);
      await db.query("reset role");
      await db.query("select set_config('request.jwt.claims','{}',true)");
      await db.query(
        "update public.role_permissions set scope='all' where role_id=$1 and permission_key='deals.read'",
        [role],
      );
      await db.query(
        "insert into public.field_permissions(organization_id,role_id,entity,field,access) values($1,$2,'deal','value','hidden')",
        [org, role],
      );
      await actor(db, viewer, "aal1");
      await expectDbError(db, read, [org], /permission/i);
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
