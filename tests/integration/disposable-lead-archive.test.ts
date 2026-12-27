import { afterAll, describe, expect, it } from "vitest";
import { closePool, expectDbError, orgId, TEST_DATABASE_URL, userId, withSetup } from "./db-helpers";

const target = TEST_DATABASE_URL ? new URL(TEST_DATABASE_URL) : null;
const enabled =
  process.env.AJIX_DISPOSABLE_LEAD_ARCHIVE === "1" &&
  target?.hostname === "127.0.0.1" &&
  target.port === "55439" &&
  target.pathname === "/ajix_lead_archive_v2_qa" &&
  !target.search;
afterAll(closePool);

describe.skipIf(!enabled)("archived Lead workflow in disposable PostgreSQL", () => {
  it("restores eligible own/team records only and preserves owner/status and audit", async () => {
    const org = await orgId("falcon-interiors"),
      foreign = await orgId("oasis-realty");
    const sara = await userId("sara@falcon.dev"),
      rahul = await userId("rahul@falcon.dev"),
      manager = await userId("manager@falcon.dev");
    const records: Record<string, string> = {};
    let original = "";
    await withSetup(
      async (db) => {
        const status = (
          await db.query<{ id: string }>(
            "select id from public.lead_statuses where organization_id=$1 and is_default",
            [org],
          )
        ).rows[0]?.id;
        if (!status) throw Error("Lead status missing");
        original = status;
        for (const [key, owner, deleted] of [
          ["own", sara, false],
          ["team", sara, false],
          ["peer", rahul, false],
          ["duplicate", sara, false],
          ["deleted", sara, true],
        ] as const) {
          const result = await db.query<{ id: string }>(
            `
          insert into public.leads(organization_id,first_name,owner_id,status_id,archived_at,deleted_at)
          values($1,$2,$3,$4,now(),case when $5 then now() end) returning id
        `,
            [org, "Synthetic lead " + key, owner, status, deleted],
          );
          const lead = result.rows[0]?.id;
          if (!lead) throw Error("Lead fixture missing");
          records[key] = lead;
        }
        await db.query(
          "insert into public.duplicate_candidates(organization_id,record_type,record_id,match_type,match_id,reasons,score,status) values($1,'lead',$2,'lead',$3,array['synthetic'],100,'archived')",
          [org, records.duplicate, records.peer],
        );
      },
      { email: "sara@falcon.dev" },
      async (db) => {
        const switchActor = async (id: string) => {
          await db.query("set local role authenticated");
          await db.query("select set_config('request.jwt.claims',$1,true)", [
            JSON.stringify({ sub: id, role: "authenticated", aal: "aal2" }),
          ]);
        };
        const list = async () =>
          (await db.query("select public.workspace_archived_leads($1) as result", [org])).rows[0]?.result
            .rows as Array<{ id: string; name: string | null; blocked: string | null }>;
        const set = async (id: string | undefined, action = "restore") =>
          (await db.query("select public.workspace_set_lead_archive($1,$2,$3) as count", [org, [id], action])).rows[0]
            ?.count;
        expect((await list()).find((r) => r.id === records.own)?.name).toBe("Synthetic lead own");
        expect((await list()).map((r) => r.id)).not.toContain(records.peer);
        expect((await list()).map((r) => r.id)).not.toContain(records.deleted);
        expect((await list()).find((r) => r.id === records.duplicate)?.blocked).toBe("duplicate");
        await expectDbError(db, "select public.workspace_archived_leads($1)", [foreign], /permission/i);
        await expectDbError(
          db,
          "update public.leads set archived_at=null where organization_id=$1 and id=$2",
          [org, records.own],
          /restore archived leads/i,
        );
        expect(await set(records.peer)).toBe(0);
        expect(await set(records.duplicate)).toBe(0);
        expect(await set(records.deleted)).toBe(0);
        expect(await set(records.own)).toBe(1);
        expect(await set(records.own)).toBe(0);
        expect(await set(records.own, "archive")).toBe(1);
        await switchActor(manager);
        expect((await list()).map((r) => r.id)).toContain(records.team);
        expect((await list()).map((r) => r.id)).not.toContain(records.peer);
        expect(await set(records.team)).toBe(1);
        expect(await set(records.peer)).toBe(0);
        await db.query("reset role");
        expect(
          (await db.query("select owner_id,status_id,archived_at from public.leads where id=$1", [records.team]))
            .rows[0],
        ).toEqual({ owner_id: sara, status_id: original, archived_at: null });
        expect(
          (
            await db.query(
              "select action,actor_id from public.audit_logs where entity_id=$1 and action='lead.restored'",
              [records.team],
            )
          ).rows,
        ).toEqual([{ action: "lead.restored", actor_id: manager }]);
        await db.query(
          `
        insert into public.field_permissions(organization_id,role_id,entity,field,access)
        select organization_id,role_id,'lead','full_name','hidden' from public.organization_memberships where organization_id=$1 and user_id=$2
        on conflict(role_id,entity,field) do update set access=excluded.access
      `,
          [org, sara],
        );
        await db.query(
          "delete from public.role_permissions p using public.organization_memberships m where m.organization_id=$1 and m.user_id=$2 and m.role_id=p.role_id and p.permission_key='leads.update'",
          [org, sara],
        );
        await switchActor(sara);
        expect((await list()).find((r) => r.id === records.own)).toMatchObject({ name: null, blocked: "access" });
        await expectDbError(
          db,
          "select public.workspace_set_lead_archive($1,$2,'restore')",
          [org, [records.own]],
          /permission/i,
        );
      },
    );
  });
});
