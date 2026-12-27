import { afterAll, describe, expect, it } from "vitest";
import { closePool, expectDbError, orgId, TEST_DATABASE_URL, userId, withSetup } from "./db-helpers";

afterAll(closePool);
const resend = "select public.workspace_resend_invitation($1,$2) data";

describe.skipIf(!TEST_DATABASE_URL)("workspace invitation resend", () => {
  it("replaces a pending or lapsed code once, preserving recipient, role and team", async () => {
    const org = await orgId("falcon-interiors"),
      foreign = await orgId("oasis-realty"),
      employee = await userId("sara@falcon.dev"),
      foreignOwner = await userId("owner@oasis.dev"),
      owner = await userId("owner@falcon.dev");
    let role = "",
      team = "";
    const ids: Record<string, string> = {};
    await withSetup(
      async (db) => {
        role = (
          await db.query(
            "select id from public.organization_roles where organization_id=$1 and not is_superuser and archived_at is null order by rank limit 1",
            [org],
          )
        ).rows[0].id;
        team = (
          await db.query("insert into public.teams(organization_id,name) values($1,'Synthetic resend') returning id", [
            org,
          ])
        ).rows[0].id;
        for (const [name, status, expires] of [
          ["pending", "pending", "2 days"],
          ["lapsed", "pending", "-2 days"],
          ["revoked", "revoked", "2 days"],
          ["accepted", "accepted", "2 days"],
        ])
          ids[name!] = (
            await db.query(
              "insert into public.invitations(kind,organization_id,email,full_name,role_id,team_id,token_hash,status,expires_at) values('organization',$1,$2::text,'Synthetic Person',$3,$4,private.sha256_hex($2::text||'-old'),$5,now()+$6::interval) returning id",
              [org, `${name}@resend.example.test`, role, team, status, expires],
            )
          ).rows[0].id;
      },
      { email: "owner@falcon.dev" },
      async (db) => {
        const read = async (token: string) =>
          (await db.query("select public.get_invitation($1) data", [token])).rows[0].data;
        const before = await read("pending@resend.example.test-old");
        for (const name of ["pending", "lapsed"]) {
          const email = `${name}@resend.example.test`;
          const result = (await db.query(resend, [org, ids[name]])).rows[0].data;
          expect(result).toMatchObject({ email, full_name: "Synthetic Person" });
          expect(await read(result.token)).toEqual({ ...before, email, expires_at: expect.any(String) });
          expect((await db.query(resend, [org, ids[name]])).rows[0].data).toBeNull();
          await db.query("reset role");
          const rows = (
            await db.query(
              "select status,role_id,team_id,expires_at>now()+interval '6 days' fresh from public.invitations where email=$1 order by status",
              [email],
            )
          ).rows;
          expect(rows).toEqual([
            { status: "pending", role_id: role, team_id: team, fresh: true },
            expect.objectContaining({ status: "revoked" }),
          ]);
          const audit = await db.query(
            "select changes from public.audit_logs where organization_id=$1 and action='invitation.resent' and changes->>'previous_invitation_id'=$2",
            [org, ids[name]],
          );
          expect(audit.rowCount).toBe(1);
          expect(JSON.stringify(audit.rows)).not.toContain(result.token);
          await db.query("set local role authenticated");
        }
        expect(await read("pending@resend.example.test-old")).not.toEqual(before);
        for (const name of ["revoked", "accepted"])
          expect((await db.query(resend, [org, ids[name]])).rows[0].data).toBeNull();
        await expectDbError(db, resend, [foreign, ids.revoked], /permission/i);
        for (const sub of [employee, foreignOwner]) {
          await db.query("select set_config('request.jwt.claims',$1,true)", [
            JSON.stringify({ sub, role: "authenticated", aal: "aal1" }),
          ]);
          await expectDbError(db, resend, [org, ids.revoked], /permission/i);
        }
        await db.query("select set_config('request.jwt.claims',$1,true)", [
          JSON.stringify({ sub: owner, role: "authenticated", aal: "aal1" }),
        ]);
        await expectDbError(db, resend, [org, crypto.randomUUID()], /permission/i);
      },
    );
  });
});
