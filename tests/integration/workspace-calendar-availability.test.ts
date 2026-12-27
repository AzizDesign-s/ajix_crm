import { afterAll, describe, expect, it } from "vitest";
import { closePool, expectDbError, orgId, TEST_DATABASE_URL, userId, withSetup } from "./db-helpers";
const loc = TEST_DATABASE_URL ? new URL(TEST_DATABASE_URL) : null;
const enabled = loc?.hostname === "127.0.0.1" && loc.pathname === "/ajix_calendar_availability_qa" && !loc.search;
afterAll(closePool);

describe.skipIf(!enabled)("scoped calendar availability", () => {
  it("uses configured local work windows and shares only half-hour occupancy with authorized scope", async () => {
    const [org, foreignOrg, owner, foreign] = await Promise.all([
      orgId("falcon-interiors"),
      orgId("oasis-realty"),
      userId("owner@falcon.dev"),
      userId("owner@oasis.dev"),
    ]);
    let day = "",
      tomorrow = "",
      scoped = "",
      role = "";
    const sql = "select public.workspace_calendar_availability($1,$2,$3) as v";
    await withSetup(
      async (db) => {
        ({ sample_day: day, tomorrow } = (
          await db.query(
            "select (now() at time zone 'Asia/Dubai')::date::text as sample_day,((now() at time zone 'Asia/Dubai')::date+1)::text as tomorrow",
          )
        ).rows[0]);
        ({ user_id: scoped, role_id: role } = (
          await db.query(
            "select m.user_id,m.role_id from public.organization_memberships m join public.organization_roles r on r.id=m.role_id where m.organization_id=$1 and m.status='active' and m.license_key='full' and not r.is_superuser order by m.user_id limit 1",
            [org],
          )
        ).rows[0]);
        await db.query("update public.organizations set timezone='Asia/Dubai' where id=$1", [org]);
        await db.query(
          "update public.organization_settings set business_hours=jsonb_build_object('start','09:15','end','10:20','days',jsonb_build_array(extract(isodow from $2::date)::int-1)) where organization_id=$1",
          [org, day],
        );
        await db.query(
          "insert into public.role_permissions(organization_id,role_id,permission_key,scope) values($1,$2,'calendar.read','all'),($1,$2,'activities.read','own') on conflict(role_id,permission_key) do update set scope=excluded.scope",
          [org, role],
        );
        for (const [person, status, start, end] of [
          [owner, "open", "08:45", "09:30"],
          [owner, "cancelled", "09:45", "10:15"],
          [owner, "open", "10:16", null],
          [scoped, "open", "09:48", "10:02"],
        ])
          await db.query(
            "insert into public.activities(organization_id,owner_id,type,subject,status,start_at,end_at) values($1,$2,'meeting','Not exposed subject',$3,($4::date+$5::time) at time zone 'Asia/Dubai',($4::date+$6::time) at time zone 'Asia/Dubai')",
            [org, person, status, day, start, end],
          );
      },
      { email: "owner@falcon.dev", aal: "aal2" },
      async (db) => {
        const run = async (workspace: string, selected: string | null, person: string | null) =>
          (await db.query(sql, [workspace, selected, person])).rows[0].v;
        expect(await run(org, null, null)).toMatchObject({
          status: "people",
          owners: expect.arrayContaining([owner, scoped]),
        });
        await db.query("set local time zone 'UTC'");
        expect(await run(org, day, owner)).toEqual({
          status: "available",
          slots: [
            { from: expect.stringContaining("T05:15"), to: expect.stringContaining("T05:45"), busy: true },
            { from: expect.stringContaining("T05:45"), to: expect.stringContaining("T06:15"), busy: false },
            { from: expect.stringContaining("T06:15"), to: expect.stringContaining("T06:20"), busy: false },
          ],
        });
        expect((await run(org, day, scoped)).slots.map((slot: { busy: boolean }) => slot.busy)).toEqual([
          false,
          true,
          false,
        ]);
        expect(await run(org, tomorrow, owner)).toEqual({ status: "nonworking" });
        expect(await run(org, "2099-01-01", owner)).toEqual({ status: "invalid" });
        await expectDbError(db, sql, [org, day, foreign], /permission|forbid/i);
        await expectDbError(db, sql, [foreignOrg, day, foreign], /permission|forbid/i);
        await db.query("select set_config('request.jwt.claims',$1,true)", [
          JSON.stringify({ sub: scoped, role: "authenticated", aal: "aal2" }),
        ]);
        expect(await run(org, null, null)).toEqual({ status: "people", owners: [scoped] });
        await expectDbError(db, sql, [org, day, owner], /permission|forbid/i);
      },
    );
  });
});
