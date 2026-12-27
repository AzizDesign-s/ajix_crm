import { afterAll, describe, expect, it } from "vitest";
import { closePool, expectDbError, orgId, TEST_DATABASE_URL, userId, withSetup } from "./db-helpers";
const url = TEST_DATABASE_URL ? new URL(TEST_DATABASE_URL) : null;
const enabled = Boolean(
  url && url.hostname === "127.0.0.1" && !url.search && url.pathname === "/ajix_support_access_history_qa",
);
afterAll(closePool);
describe.skipIf(!enabled)("read-only support access history", () => {
  it("projects actual dates and allowed scope, derives expiration before maintenance, and does not leak notes/roles/tenants", async () => {
    const org = await orgId("falcon-interiors"),
      other = await orgId("oasis-realty"),
      peer = await userId("owner@oasis.dev"),
      staff = await userId("admin@ajix.dev"),
      auditor = await userId("sara@falcon.dev"),
      ordinary = await userId("rahul@falcon.dev");
    const query = "select public.workspace_support_access_history($1,$2,$3) v";
    let expired = "",
      revoked = "";
    await withSetup(
      async (db) => {
        const grant = async (orgId: string, status: string, backdated: boolean = false) =>
          (
            await db.query(
              `
   insert into public.support_access_grants(organization_id,requested_by,reason,module_scope,duration_hours,status,decided_at,starts_at,expires_at,revoked_at)
   values($1,$2,$3,array['leads','opaque-not-a-module','leads'],2,$4,
   case when $4 in ('approved','denied','expired') then clock_timestamp()-interval '2 hours' end,
   case when $4 in ('approved','expired') then clock_timestamp()-interval '2 hours' end,
   case when $4 in ('approved','expired') then clock_timestamp()+case when $5 then interval '-1 minute' else interval '2 hours' end end,
   case when $4='revoked' then clock_timestamp() end) returning id`,
              [orgId, staff, "Private request reason", status, backdated],
            )
          ).rows[0].id;
        await grant(org, "pending");
        await grant(org, "approved");
        await grant(org, "denied");
        await grant(org, "expired", true);
        revoked = await grant(org, "revoked");
        expired = await grant(org, "approved", true);
        await grant(other, "pending");
        const role = (
          await db.query(
            "insert into public.organization_roles(organization_id,key,name) values($1,'qa-audit-history','Synthetic read only auditor') returning id",
            [org],
          )
        ).rows[0].id;
        await db.query(
          "insert into public.role_permissions(organization_id,role_id,permission_key) values($1,$2,'audit.read')",
          [org, role],
        );
        await db.query(
          "update public.organization_memberships set role_id=$3 where organization_id=$1 and user_id=$2",
          [org, auditor, role],
        );
      },
      { email: "owner@falcon.dev" },
      async (db) => {
        const actor = async (sub: string) => {
          await db.query("set local role authenticated");
          await db.query("select set_config('request.jwt.claims',$1,true)", [
            JSON.stringify({ sub, role: "authenticated", aal: "aal1" }),
          ]);
        };
        const read = async (status: string | null = null, page = 1) =>
          (await db.query(query, [org, status, page])).rows[0].v;
        const all = await read();
        expect(all).toHaveLength(6);
        expect(all.map((r: { status: string }) => r.status).sort()).toEqual([
          "approved",
          "denied",
          "expired",
          "expired",
          "pending",
          "revoked",
        ]);
        expect(all.find((r: { id: string }) => r.id === revoked)).toMatchObject({
          status: "revoked",
          revoked_at: expect.any(String),
          decided_at: null,
        });
        expect(all.find((r: { id: string }) => r.id === expired)).toMatchObject({
          status: "expired",
          requested_at: expect.any(String),
          starts_at: expect.any(String),
          expires_at: expect.any(String),
          modules: [{ key: "leads", name: expect.any(String), name_ar: expect.any(String) }],
          incomplete_scope: true,
        });
        expect(await read("approved")).toHaveLength(1);
        expect(await read("expired")).toHaveLength(2);
        expect(await read(null, 2)).toEqual([]);
        expect(JSON.stringify(all)).not.toMatch(
          /Private request reason|opaque-not-a-module|requested_by|decided_by|ticket_id|organization_id/,
        );
        expect(
          (await db.query("select status from public.support_access_grants where id=$1", [expired])).rows[0].status,
        ).toBe("approved");
        await expectDbError(db, query, [org, "active", 1], /invalid/i);
        await expectDbError(db, query, [other, null, 1], /forbidden|denied|permission/i);
        await actor(auditor);
        expect(await read()).toHaveLength(6);
        await actor(ordinary);
        await expectDbError(db, query, [org, null, 1], /forbidden|denied|permission/i);
        await actor(peer);
        await expectDbError(db, query, [org, null, 1], /forbidden|denied|permission/i);
        await db.query("reset role");
        await db.query("set local role anon");
        await expectDbError(db, query, [org, null, 1], /permission/i);
      },
    );
  });
});
