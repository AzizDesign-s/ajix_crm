import type { PoolClient } from "pg";
import { afterAll, describe, expect, it } from "vitest";
import { closePool, orgId, TEST_DATABASE_URL, userId, withSetup } from "./db-helpers";

afterAll(closePool);
const become = (db: PoolClient, sub: string) =>
  db.query("select set_config('request.jwt.claims',$1,true)", [
    JSON.stringify({ sub, role: "authenticated", aal: "aal2" }),
  ]);
const owner = { email: "owner@falcon.dev", aal: "aal2" as const };

describe.skipIf(!TEST_DATABASE_URL)("reading long lists", () => {
  it("counts and reports 6,000 leads for each scope without a check per row", async () => {
    const org = await orgId("falcon-interiors");
    const [admin, manager, sara, rahul, outsider] = (await Promise.all(
      ["owner@falcon.dev", "manager@falcon.dev", "sara@falcon.dev", "rahul@falcon.dev", "omar@oasis.dev"].map(userId),
    )) as [string, string, string, string, string];
    await withSetup(
      async (db) => {
        // Triggers are not under test here and would dominate the setup time.
        await db.query("set local session_replication_role=replica");
        for (const [name, who, count] of [
          ["sara", sara, 5900],
          ["rahul", rahul, 90],
          ["nobody", null, 10],
        ])
          await db.query(
            "insert into public.leads(organization_id,first_name,owner_id,created_by,status_id) select $1,'QA long '||$2,$3,$4,(select id from public.lead_statuses where organization_id=$1 and is_default limit 1) from generate_series(1,$5::int)",
            [org, name, who, admin, count],
          );
        await db.query("set local session_replication_role=origin");
      },
      owner,
      async (db) => {
        // At about 1.5 ms for each row this needed 9 seconds for one count.
        await db.query("set local statement_timeout='4s'");
        const count = async () =>
          Number((await db.query("select count(*) n from public.leads where first_name like 'QA long %'")).rows[0].n);
        expect(await count()).toBe(6000);
        await db.query("select public.crm_dashboard($1,now()-interval '30 days',now())", [org]);
        await db.query("select public.crm_report($1,'leads_by_status',now()-interval '30 days',now(),null)", [org]);
        await become(db, sara);
        expect(await count()).toBe(5900);
        await become(db, rahul);
        expect(await count()).toBe(90);
        await become(db, outsider);
        expect(await count()).toBe(0);
        // A Manager reads the team: whoever shares it, but not records without an owner.
        await become(db, manager);
        const team = await db.query(
          "select count(*) filter(where o.user_id=$3) sara, count(*) filter(where o.user_id=$4) rahul from public.organization_memberships me join public.organization_memberships o on o.organization_id=me.organization_id and o.team_id=me.team_id where me.organization_id=$1 and me.user_id=$2",
          [org, manager, sara, rahul],
        );
        expect(await count()).toBe(Number(team.rows[0].sara) * 5900 + Number(team.rows[0].rahul) * 90);
      },
    );
  }, 60000);

  it("answers exactly like the single-record check", async () => {
    const people = ["owner@falcon.dev", "manager@falcon.dev", "sara@falcon.dev", "omar@oasis.dev", "admin@ajix.dev"];
    await withSetup(
      async (db) => {
        for (const email of people) {
          await become(db, await userId(email));
          const { rows } = await db.query(
            `select count(*)::int checked,
               count(*) filter(where private.owner_in(private.owner_filter(o.id,k.m,k.p),w.id) is distinct from private.crm_can(o.id,k.m,k.p,w.id,false))::int lists,
               count(*) filter(where private.owner_in(private.report_owner_filter(o.id,k.m,k.p),w.id) is distinct from private.workspace_report_row_visible(o.id,k.m,k.p,w.id))::int reports
             from public.organizations o
             cross join (values('leads','leads.read'),('deals','deals.read'),('activities','activities.read'),('quotations','quotations.read')) k(m,p)
             cross join (select id from auth.users union all select null) w`,
          );
          expect(rows[0].checked).toBeGreaterThan(50);
          expect([rows[0].lists, rows[0].reports], email).toEqual([0, 0]);
        }
      },
      owner,
      async () => undefined,
    );
  }, 60000);
});
