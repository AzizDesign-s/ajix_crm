import { randomUUID } from "node:crypto";
import type { PoolClient } from "pg";
import { afterAll, describe, expect, it } from "vitest";
import { closePool, expectDbError, getPool, TEST_DATABASE_URL } from "./db-helpers";

function isolatedTarget() {
  if (process.env.AJIX_DISPOSABLE_LICENSE !== "1") return false;
  if (!TEST_DATABASE_URL) throw new Error("The disposable commercial scenario requires TEST_DATABASE_URL");
  const url = new URL(TEST_DATABASE_URL);
  if (
    !["postgres:", "postgresql:"].includes(url.protocol) ||
    !["127.0.0.1", "[::1]"].includes(url.hostname) ||
    url.search ||
    (!["/ajix_license_qa", "/ajix_license_race_qa", "/ajix_org_foundation_qa"].includes(url.pathname) &&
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

suite("disposable license foundation", () => {
  it("reserves capacity, converts it to a membership, and releases expired reservations", async () => {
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

      await db.query("reset role");
      const reserve =
        "select private.create_invitation_row('organization',$1,$2,'Synthetic reservation',(select id from public.organization_roles where organization_id=$1 and key='org_admin'),null,null) as token";
      const secondEmail = randomUUID() + "@example.test";
      const thirdEmail = randomUUID() + "@example.test";
      expect((await db.query(reserve, [provision.organization_id, secondEmail])).rows[0]?.token).toBeTruthy();
      await expectDbError(db, reserve, [provision.organization_id, thirdEmail], /seat limit reached/i);
      expect(
        (
          await db.query("select license_key from public.invitations where organization_id=$1 and email=$2", [
            provision.organization_id,
            ownerEmail,
          ])
        ).rows[0]?.license_key,
      ).toBe("full");

      await actor(db, owner, "aal1");
      await db.query("select public.accept_invitation($1)", [provision.invitation_token]);
      await db.query("reset role");
      expect(
        (
          await db.query(
            "select status,license_key from public.organization_memberships where organization_id=$1 and user_id=$2",
            [provision.organization_id, owner],
          )
        ).rows,
      ).toEqual([{ status: "active", license_key: "full" }]);
      await expectDbError(db, reserve, [provision.organization_id, thirdEmail], /seat limit reached/i);

      expect(
        (await db.query(reserve, [provision.organization_id, secondEmail.toUpperCase()])).rows[0]?.token,
      ).toBeTruthy();
      expect(
        (
          await db.query(
            "select count(*)::int n from public.invitations where organization_id=$1 and status='pending'",
            [provision.organization_id],
          )
        ).rows[0]?.n,
      ).toBe(1);
      await db.query(
        "update public.invitations set expires_at=now()-interval '1 day' where email=$1 and status='pending'",
        [secondEmail],
      );
      expect((await db.query(reserve, [provision.organization_id, thirdEmail])).rows[0]?.token).toBeTruthy();
    } finally {
      try {
        await db.query("rollback");
      } finally {
        db.release();
      }
    }
    expect((await getPool().query("select id from public.organizations where slug=$1", [name])).rowCount).toBe(0);
  });

  // The winner must commit. Audit rows are immutable, so race fixtures can only run in the dedicated throwaway DB.
  const raceIt = TEST_DATABASE_URL && new URL(TEST_DATABASE_URL).pathname === "/ajix_license_race_qa" ? it : it.skip;
  raceIt.each(["read committed", "repeatable read", "serializable"] as const)(
    "allows only one transaction to reserve the final seat at %s",
    async (isolation) => {
      const pool = getPool();
      const first = await pool.connect();
      const second = await pool.connect();
      const org = randomUUID();
      const pkg = randomUUID();
      const version = randomUUID();
      const role = randomUUID();
      const name = "qa-seat-race-" + randomUUID();
      const invite =
        "insert into public.invitations(kind,organization_id,email,role_id,token_hash) values('organization',$1,$2,$3,$4)";
      try {
        await first.query("begin");
        await first.query("insert into public.organizations(id,name,slug) values($1,$2,$3)", [org, name, name]);
        await first.query(
          "insert into public.organization_roles(id,organization_id,key,name) values($1,$2,'qa_seat','Synthetic QA role')",
          [role, org],
        );
        await first.query("insert into public.packages(id,key,name,tier) values($1,$2,$2,'custom')", [pkg, name]);
        await first.query(
          "insert into public.package_versions(id,package_id,version,monthly_price,user_limit) values($1,$2,1,1,1)",
          [version, pkg],
        );
        await first.query(
          "insert into public.subscriptions(organization_id,package_version_id,status,user_limit) values($1,$2,'active',1)",
          [org, version],
        );
        await first.query("commit");

        await first.query("begin isolation level " + isolation);
        await second.query("begin isolation level " + isolation);
        await second.query("select count(*) from public.invitations where organization_id=$1", [org]);
        await first.query(invite, [org, randomUUID() + "@example.test", role, randomUUID()]);
        const competitor = second.query(invite, [org, randomUUID() + "@example.test", role, randomUUID()]).then(
          () => "accepted",
          (error: { code?: string }) => error.code,
        );
        await first.query("commit");
        expect(await competitor).toBe(isolation === "read committed" ? "P0001" : "40001");
        await second.query("rollback");
        expect(
          (
            await first.query(
              "select count(*)::int n from public.invitations where organization_id=$1 and status='pending'",
              [org],
            )
          ).rows[0]?.n,
        ).toBe(1);
      } finally {
        await first.query("rollback").catch(() => {});
        await second.query("rollback").catch(() => {});
        first.release();
        second.release();
      }
    },
  );
});
