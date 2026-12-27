import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { closePool, expectDbError, orgId, TEST_DATABASE_URL, userId, withSetup } from "./db-helpers";
import { assignDisposableRestrictedLicense, reassignDisposableOperationalWork } from "./restricted-license-fixture";

const url = TEST_DATABASE_URL ? new URL(TEST_DATABASE_URL) : null;
const enabled =
  url?.pathname === "/ajix_personal_forecast_qa" &&
  ["127.0.0.1", "localhost", "[::1]"].includes(url.hostname) &&
  !url.search;
afterAll(closePool);

describe.skipIf(!enabled)("personal monthly forecast against an assigned target", () => {
  const rpc = "select public.workspace_personal_target_forecast($1) d";
  it("uses self-owned visible rows and a civil-month target, never another member or currency", async () => {
    const org = await orgId("falcon-interiors"),
      foreign = await orgId("oasis-realty"),
      actor = await userId("sara@falcon.dev"),
      peer = await userId("manager@falcon.dev");
    let role: string, member: string, expected: number;
    await withSetup(
      async (db) => {
        role = (
          await db.query(
            "insert into public.organization_roles(organization_id,key,name,rank) values ($1,'qa_forecast','QA personal forecast',5) returning id",
            [org],
          )
        ).rows[0].id;
        await db.query(
          "insert into public.role_permissions(organization_id,role_id,permission_key,scope) values ($1,$2,'deals.read','own')",
          [org, role],
        );
        member = (
          await db.query(
            "update public.organization_memberships set role_id=$1 where organization_id=$2 and user_id=$3 returning id",
            [role, org, actor],
          )
        ).rows[0].id;
        const peerMember = (
          await db.query("select id from public.organization_memberships where organization_id=$1 and user_id=$2", [
            org,
            peer,
          ])
        ).rows[0].id;
        await db.query("update organizations set currency='KWD', timezone='Asia/Dubai' where id=$1", [org]);
        await db.query(
          "update deals set deleted_at=now() where organization_id=$1 and currency='KWD' and deleted_at is null",
          [org],
        );
        const p = (
          await db.query(
            "select month_start::text,currency,timezone,(statement_timestamp() at time zone timezone)::date::text today from private.workspace_sales_target_period($1)",
            [org],
          )
        ).rows[0];
        await db.query(
          "insert into private.workspace_personal_sales_targets(membership_id,month_start,currency,target,configured_by) values($1,$3,$4,1000,$5),($2,$3,$4,77777,$5) on conflict(membership_id,month_start,currency) do update set target=excluded.target",
          [member, peerMember, p.month_start, p.currency, peer],
        );
        const stage = (
          await db.query(
            "select o.id as opened,o.pipeline_id,o.probability,(select w.id from pipeline_stages w where w.pipeline_id=o.pipeline_id and w.kind='won' limit 1) as won from pipeline_stages o where o.organization_id=$1 and o.kind='open' and exists(select 1 from pipeline_stages w where w.pipeline_id=o.pipeline_id and w.kind='won') limit 1",
            [org],
          )
        ).rows[0];
        expected = 250.005 + stage.probability;
        for (const [name, owner, phase, value, prob, curr, dateExpr, deleted] of [
          ["Won", actor, stage.won, 150.25, null, "KWD", "$7::date", false],
          ["Future won", actor, stage.won, 800, null, "KWD", "$7::date", false],
          ["Prior month won", actor, stage.won, 800, null, "KWD", "$7::date", false],
          ["Open own", actor, stage.opened, 500.01, 50, "KWD", "$7::date", false],
          ["Open fallback", actor, stage.opened, 100, null, "KWD", "$7::date", false],
          ["Overdue", actor, stage.opened, 999, 100, "KWD", "$7::date-1", false],
          [
            "Next month",
            actor,
            stage.opened,
            999,
            100,
            "KWD",
            "date_trunc('month',$7::date)+interval '1 month'",
            false,
          ],
          ["Undated", actor, stage.opened, 999, 100, "KWD", "nullif($7::date,$7::date)", false],
          ["Other currency", actor, stage.opened, 999, 100, "USD", "$7::date", false],
          ["Other owner", peer, stage.opened, 999, 100, "KWD", "$7::date", false],
          ["Other owner won", peer, stage.won, 999, 100, "KWD", "$7::date", false],
          ["Deleted", actor, stage.opened, 999, 100, "KWD", "$7::date", true],
        ] as const) {
          const result = await db.query(
            `insert into deals(organization_id,owner_id,pipeline_id,stage_id,name,currency,expected_close_date,value,probability,deleted_at)
            values($1,$2,$3,$4,$5,$6,${dateExpr},$8,$9,case when $10::boolean then now() else null end) returning id`,
            [
              org,
              owner,
              stage.pipeline_id,
              phase,
              "QA " + name + " " + randomUUID(),
              curr,
              p.today,
              value,
              prob,
              deleted,
            ],
          );
          if (name.includes("Future won") || name.includes("Prior month won")) {
            await db.query("select private.allow_workflow('deal_stage')");
            await db.query(
              "update deals set won_at=case when $2::boolean then now()+interval '1 hour' else (($3::date::timestamp at time zone 'Asia/Dubai')-interval '1 second') end where id=$1",
              [result.rows[0].id, name === "Future won", p.month_start],
            );
          }
        }
      },
      { email: "sara@falcon.dev" },
      async (db) => {
        const read = async () => (await db.query(rpc, [org])).rows[0].d;
        const model = await read();
        expect(model).toMatchObject({
          timezone: "Asia/Dubai",
          currency: "KWD",
          target: "1000.00",
          booked: "150.25",
          weighted: expected.toFixed(3),
          open_count: 2,
          projected: (150.25 + expected).toFixed(3),
          variance: (150.25 + expected - 1000).toFixed(3),
        });
        await expectDbError(db, rpc, [foreign], /permission/i);
        await expectDbError(db, "select * from private.workspace_personal_sales_targets", [], /permission/i);
        await db.query("reset role");
        await db.query(
          "delete from private.workspace_personal_sales_targets where membership_id=$1 and month_start=$2 and currency='KWD'",
          [member, model.month],
        );
        // Expanding the role's deal visibility must not change the personal scope.
        await db.query(
          "update public.role_permissions set scope='all' where organization_id=$1 and role_id=$2 and permission_key='deals.read'",
          [org, role],
        );
        await db.query("set local role authenticated");
        expect(await read()).toMatchObject({
          target: null,
          variance: null,
          weighted: expected.toFixed(3),
          booked: "150.25",
        });
        await db.query("reset role");
        await db.query(
          "update deals set deleted_at=now() where organization_id=$1 and owner_id=$2 and currency='KWD' and deleted_at is null",
          [org, actor],
        );
        await db.query("set local role authenticated");
        expect(await read()).toMatchObject({
          target: null,
          variance: null,
          weighted: "0",
          booked: "0",
          open_count: 0,
          projected: "0",
        });
        for (const field of ["value", "owner_id", "expected_close_date", "probability", "won_at"]) {
          await db.query("reset role");
          await db.query(
            "insert into public.field_permissions(organization_id,role_id,entity,field,access) values($1,$2,'deal',$3,'hidden')",
            [org, role, field],
          );
          await db.query("set local role authenticated");
          await expectDbError(db, rpc, [org], /permission/i);
          await db.query("reset role");
          await db.query("delete from public.field_permissions where organization_id=$1 and role_id=$2 and field=$3", [
            org,
            role,
            field,
          ]);
          await db.query("set local role authenticated");
        }
        await db.query("reset role");
        await db.query(
          "delete from public.role_permissions where organization_id=$1 and role_id=$2 and permission_key='deals.read'",
          [org, role],
        );
        await db.query("set local role authenticated");
        await expectDbError(db, rpc, [org], /permission/i);
      },
    );
  });

  it.each(["lite", "billing"] as const)("never grants forecasts to an active %s license", async (license) => {
    const org = await orgId("falcon-interiors"),
      actor = await userId("sara@falcon.dev");
    await withSetup(
      async (db) => {
        const sub = (
          await db.query("select id from public.subscriptions where organization_id=$1 and status='active'", [org])
        ).rows[0].id;
        const membership = (
          await db.query("select id from public.organization_memberships where organization_id=$1 and user_id=$2", [
            org,
            actor,
          ])
        ).rows[0].id;
        await reassignDisposableOperationalWork(db, org, actor, await userId("owner@falcon.dev"));
        await assignDisposableRestrictedLicense(db, await userId("admin@ajix.dev"), org, sub, membership, license);
      },
      { email: "sara@falcon.dev" },
      async (db) => await expectDbError(db, rpc, [org], /permission/i),
    );
  });
});
