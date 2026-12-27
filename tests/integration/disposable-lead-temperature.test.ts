import { afterAll, describe, expect, it } from "vitest";
import { closePool, expectDbError, orgId, TEST_DATABASE_URL, userId, withSetup } from "./db-helpers";
const url = TEST_DATABASE_URL ? new URL(TEST_DATABASE_URL) : null;
const enabled =
  process.env.AJIX_DISPOSABLE_LEAD_TEMP === "1" &&
  url?.hostname === "127.0.0.1" &&
  url.port === "55439" &&
  url.pathname === "/ajix_lead_temp_qa" &&
  !url.search;
afterAll(closePool);
describe.skipIf(!enabled)("private manual lead temperature", () => {
  it("enforces scoped field access, keeps revision on clear and never exports a raw column", async () => {
    const org = await orgId("falcon-interiors"),
      foreign = await orgId("oasis-realty");
    const owner = await userId("owner@falcon.dev"),
      member = await userId("sara@falcon.dev"),
      peer = await userId("rahul@falcon.dev");
    let lead: string, otherLead: string;
    await withSetup(
      async (db) => {
        const make = async (user: string) =>
          (
            await db.query(
              "insert into public.leads(organization_id,first_name,status_id,owner_id) select $1,'Synthetic temperature',id,$2 from public.lead_statuses where organization_id=$1 and category='open' limit 1 returning id",
              [org, user],
            )
          ).rows[0].id;
        lead = await make(member);
        otherLead = await make(peer);
        await db.query(
          `insert into public.role_permissions(organization_id,role_id,permission_key,scope)
     select m.organization_id,m.role_id,p.key,'own'::public.record_scope from public.organization_memberships m
     cross join unnest(array['leads.read','leads.update']) p(key) where m.organization_id=$1 and m.user_id=$2
     on conflict(role_id,permission_key) do update set scope='own'`,
          [org, member],
        );
        await db.query(
          `insert into public.field_permissions(organization_id,role_id,entity,field,access)
     select organization_id,role_id,'lead','temperature','read' from public.organization_memberships where organization_id=$1 and user_id=$2
     on conflict(role_id,entity,field) do update set access='read'`,
          [org, member],
        );
      },
      { email: "owner@falcon.dev" },
      async (db) => {
        const get = "select public.workspace_lead_temperature($1,$2) data",
          set = "select public.workspace_set_lead_temperature($1,$2,$3,$4) data";
        const read = async () => (await db.query(get, [org, lead])).rows[0].data;
        const write = async (revision: number, state: string | null) =>
          (await db.query(set, [org, lead, revision, state])).rows[0].data;
        expect(await read()).toEqual({ temperature: null, revision: "0", can_edit: true });
        expect(await write(0, "warm")).toBe("saved");
        expect(await write(0, "hot")).toBe("stale");
        expect(await write(1, null)).toBe("saved");
        expect(await write(0, "hot")).toBe("stale");
        expect(await write(2, "cold")).toBe("saved");
        await expectDbError(db, set, [foreign, lead, 3, "warm"], /permission/i);
        await expectDbError(db, set, [org, lead, 3, "random"], /invalid/i);
        await expectDbError(db, "select temperature from private.workspace_lead_temperatures", [], /permission/i);
        expect(
          (await db.query("select to_jsonb(l) ? 'temperature' supported from public.leads l where id=$1", [lead]))
            .rows[0].supported,
        ).toBe(false);
        const claims = async (sub: string) =>
          db.query("select set_config('request.jwt.claims',$1,true)", [
            JSON.stringify({ sub, role: "authenticated", aal: "aal1" }),
          ]);
        await claims(member);
        expect(await read()).toEqual({ temperature: "cold", revision: "3", can_edit: false });
        await expectDbError(db, set, [org, lead, 3, "hot"], /permission/i);
        await expectDbError(db, get, [org, otherLead], /permission/i);
        await db.query("reset role");
        await db.query(
          `update public.field_permissions f set access='hidden' where organization_id=$1 and entity='lead' and field='temperature'
     and role_id=(select role_id from public.organization_memberships where organization_id=$1 and user_id=$2)`,
          [org, member],
        );
        await db.query("set local role authenticated");
        await claims(member);
        await expectDbError(db, get, [org, lead], /permission/i);
        await claims(owner);
        expect(await read()).toEqual({ temperature: "cold", revision: "3", can_edit: true });
      },
    );
  });
});
