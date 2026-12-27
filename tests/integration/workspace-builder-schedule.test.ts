import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { closePool, expectDbError, orgId, TEST_DATABASE_URL, userId, withSetup } from "./db-helpers";

const target = TEST_DATABASE_URL ? new URL(TEST_DATABASE_URL) : null;
afterAll(closePool);
describe.skipIf(
  !target ||
    target.hostname !== "127.0.0.1" ||
    target.port !== "55439" ||
    target.pathname !== "/ajix_builder_schedule_final_qa" ||
    Boolean(target.search),
)("private count-only report refresh", () => {
  it("schedules current All-scope Deals counts with actual MFA and records truthful private runs once", async () => {
    const org = await orgId("falcon-interiors"),
      foreign = await orgId("oasis-realty");
    const actor = await userId("sara@falcon.dev"),
      peer = await userId("rahul@falcon.dev"),
      other = await userId("owner@oasis.dev");
    const factor = randomUUID();
    let role = "";
    await withSetup(
      async (db) => {
        await db.query(
          "create table if not exists auth.mfa_factors(id uuid primary key,user_id uuid not null,status text not null)",
        );
        await db.query("insert into auth.mfa_factors(id,user_id,status) values($1,$2,'verified')", [factor, actor]);
        role = (
          await db.query(
            "select role_id from public.organization_memberships where organization_id=$1 and user_id=$2",
            [org, actor],
          )
        ).rows[0].role_id;
        for (const key of ["reports.read", "deals.read"])
          await db.query(
            "insert into public.role_permissions(organization_id,role_id,permission_key,scope) values($1,$2,$3,'all') on conflict(role_id,permission_key) do update set scope='all'",
            [org, role, key],
          );
        // Use a fixed narrow UTC date with no seeded deals. Both actor and peer count under All,
        // and another tenant, deleted record and next day do not count.
        const add = async (tenant: string, owner: string, kind: string, when: string, deleted = false) => {
          const stage = (
            await db.query(
              "select pipeline_id,id from public.pipeline_stages where organization_id=$1 and kind=$2 order by sort_order limit 1",
              [tenant, kind],
            )
          ).rows[0];
          await db.query(
            "insert into public.deals(organization_id,name,pipeline_id,stage_id,owner_id,created_at,value,currency,lost_reason,deleted_at) values($1,'Synthetic private deal',$2,$3,$4,$5,12345,'AED',$6,$7)",
            [
              tenant,
              stage.pipeline_id,
              stage.id,
              owner,
              when,
              kind === "lost" ? "Other" : null,
              deleted ? "2022-07-16" : null,
            ],
          );
        };
        await add(org, actor, "open", "2022-07-15T00:00:00Z");
        await add(org, peer, "won", "2022-07-15T23:59:59.999999Z");
        await add(org, actor, "lost", "2022-07-15T10:00:00Z");
        await add(org, actor, "open", "2022-07-15T11:00:00Z", true);
        await add(org, peer, "won", "2022-07-16T00:00:00Z");
        await add(foreign, other, "lost", "2022-07-15T10:00:00Z");
      },
      { email: "sara@falcon.dev", aal: "aal2" },
      async (db) => {
        const as = async (sub: string, aal = "aal2") => {
          await db.query("set local role authenticated");
          await db.query("select set_config('request.jwt.claims',$1,true)", [
            JSON.stringify({ sub, role: "authenticated", aal }),
          ]);
        };
        const service = async () => {
          await db.query("set local role service_role");
          await db.query("select set_config('request.jwt.claims',$1,true)", [JSON.stringify({ role: "service_role" })]);
          expect((await db.query("select auth.uid() id")).rows[0].id).toBeNull();
          return (await db.query("select public.run_workspace_builder_schedules() n")).rows[0].n;
        };
        const save =
          "select public.change_workspace_builder_definition($1,'save',null,$2,'deals',array['count'],'2022-07-15','2022-07-15') v";
        const list = "select public.workspace_builder_definitions($1) v";
        const read = "select public.read_workspace_builder_schedule($1,$2) v";
        const enable = "select public.set_workspace_builder_schedule($1,$2,$3,$4) v";
        expect((await db.query(save, [org, "Scheduled count"])).rows[0].v).toBe("saved");
        expect((await db.query(save, [org, "Second private report"])).rows[0].v).toBe("saved");
        const defs = (await db.query(list, [org])).rows[0].v;
        const id = defs.find((d: { name: string }) => d.name === "Scheduled count").id,
          next = defs.find((d: { name: string }) => d.name === "Second private report").id;
        expect((await db.query(read, [org, id])).rows[0].v).toEqual({ status: "off" });
        await expectDbError(db, "select * from private.workspace_builder_schedules", [], /permission/i);
        await expectDbError(db, "select public.run_workspace_builder_schedules()", [], /permission/i);
        await as(actor, "aal1");
        expect((await db.query(enable, [org, id, true, "daily"])).rows[0].v).toBe("mfa_needed");
        expect((await db.query(read, [org, id])).rows[0].v).toEqual({ status: "mfa_needed" });
        await as(actor);
        await expectDbError(db, enable, [foreign, id, true, "daily"], /permission/i);
        await db.query("reset role");
        await db.query(
          "update public.role_permissions set scope='own' where role_id=$1 and permission_key='deals.read'",
          [role],
        );
        await as(actor);
        expect((await db.query(enable, [org, id, true, "daily"])).rows[0].v).toBe("unsupported");
        await db.query("reset role");
        await db.query(
          "update public.role_permissions set scope='all' where role_id=$1 and permission_key='deals.read'",
          [role],
        );
        await as(actor);
        expect((await db.query(enable, [org, id, true, "weekly"])).rows[0].v).toBe("active");
        expect((await db.query(enable, [org, id, true, "weekly"])).rows[0].v).toBe("active");
        expect((await db.query(enable, [org, next, true, "daily"])).rows[0].v).toBe("occupied");
        const active = (await db.query(read, [org, id])).rows[0].v;
        expect(active).toMatchObject({ status: "active", frequency: "weekly", history: [] });
        const weekday = (
          await db.query(
            "select extract(isodow from ($1::timestamptz at time zone $2)) n, (($1::timestamptz at time zone $2)::time)::text t",
            [active.nextAt, active.zone],
          )
        ).rows[0];
        expect(weekday).toEqual({ n: "1", t: "00:00:00" });
        const manual = (
          await db.query(
            "select public.preview_workspace_custom_report($1,'deals',array['count'],'2022-07-15','2022-07-15') v",
            [org],
          )
        ).rows[0].v;
        expect(manual.rows).toEqual(["open", "won", "lost"].map((label) => ({ label, values: { count: 1 } })));
        await as(peer);
        await expectDbError(db, read, [org, id], /permission/i);
        await expectDbError(db, enable, [org, id, false, null], /permission/i);
        await db.query("reset role");
        // Synthetic due window only. No service work is executed outside this rolled-back transaction.
        const due = (
          await db.query(
            "update private.workspace_builder_schedules set next_at=statement_timestamp()-interval '1 minute' where definition_id=$1 returning next_at",
            [id],
          )
        ).rows[0].next_at;
        expect(await service()).toBe(1);
        expect(await service()).toBe(0);
        await as(actor);
        const result = (await db.query(read, [org, id])).rows[0].v;
        expect(result.history).toHaveLength(1);
        expect(result.history[0]).toMatchObject({ counts: { open: 1, won: 1, lost: 1 } });
        expect(Date.parse(result.history[0].dueAt)).toBe(due.getTime());
        expect(Date.parse(result.history[0].ranAt)).toBeGreaterThanOrEqual(due.getTime());
        expect(JSON.stringify(result)).not.toContain("Synthetic private deal");
        expect(JSON.stringify(result)).not.toContain("12345");
        // Old missed windows are not recorded, even though they were technically due.
        await db.query("reset role");
        await db.query(
          "update private.workspace_builder_schedules set next_at=statement_timestamp()-interval '27 hours' where definition_id=$1",
          [id],
        );
        expect(await service()).toBe(0);
        await as(actor);
        expect((await db.query(read, [org, id])).rows[0].v.history).toHaveLength(1);
        // Current field permission withdrawal hides previous results immediately and removes
        // the schedule on its next due check, including the previously stored private counts.
        await db.query("reset role");
        await db.query(
          "insert into public.field_permissions(organization_id,role_id,entity,field,access) values($1,$2,'deal','status','hidden') on conflict(role_id,entity,field) do update set access='hidden'",
          [org, role],
        );
        await as(actor);
        await expectDbError(db, read, [org, id], /permission/i);
        await db.query("reset role");
        await db.query(
          "update private.workspace_builder_schedules set next_at=statement_timestamp()-interval '1 minute' where definition_id=$1",
          [id],
        );
        expect(await service()).toBe(0);
        await db.query("reset role");
        expect(
          (
            await db.query("select count(*)::int n from private.workspace_builder_schedules where definition_id=$1", [
              id,
            ])
          ).rows[0].n,
        ).toBe(0);
        expect(
          (
            await db.query(
              "select count(*)::int n from private.workspace_builder_scheduled_results where definition_id=$1",
              [id],
            )
          ).rows[0].n,
        ).toBe(0);
        await db.query(
          "delete from public.field_permissions where organization_id=$1 and role_id=$2 and entity='deal' and field='status'",
          [org, role],
        );
        await as(actor);
        expect((await db.query(enable, [org, id, true, "daily"])).rows[0].v).toBe("active");
        await db.query("reset role");
        await db.query("delete from auth.mfa_factors where id=$1", [factor]);
        await db.query(
          "update private.workspace_builder_schedules set next_at=statement_timestamp()-interval '1 minute' where definition_id=$1",
          [id],
        );
        expect(await service()).toBe(0);
        await as(actor);
        expect((await db.query(read, [org, id])).rows[0].v).toEqual({ status: "off" });
        await db.query("reset role");
        await db.query("insert into auth.mfa_factors(id,user_id,status) values($1,$2,'verified')", [factor, actor]);
        await as(actor);
        expect((await db.query(enable, [org, id, true, "daily"])).rows[0].v).toBe("active");
        await db.query("reset role");
        await db.query(
          "update public.organization_module_activations set is_active=false where organization_id=$1 and module_key='deals'",
          [org],
        );
        await db.query(
          "update private.workspace_builder_schedules set next_at=statement_timestamp()-interval '1 minute' where definition_id=$1",
          [id],
        );
        expect(await service()).toBe(0);
        await db.query("reset role");
        expect(
          (
            await db.query("select count(*)::int n from private.workspace_builder_schedules where definition_id=$1", [
              id,
            ])
          ).rows[0].n,
        ).toBe(0);
        await db.query(
          "update public.organization_module_activations set is_active=true where organization_id=$1 and module_key='deals'",
          [org],
        );
        await as(actor);
        expect((await db.query(enable, [org, id, true, "daily"])).rows[0].v).toBe("active");
        await db.query("reset role");
        await db.query(
          "update private.workspace_builder_schedules set expires_at=statement_timestamp()-interval '1 second' where definition_id=$1",
          [id],
        );
        expect(await service()).toBe(0);
        await as(actor);
        expect((await db.query(read, [org, id])).rows[0].v).toEqual({ status: "off" });
      },
    );
  });
});
